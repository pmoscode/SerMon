package alerting

import (
	"context"
	"fmt"
	"math"
	"path"
	"slices"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/fleet"
	"github.com/pmoscode/SerMon/server/internal/app/metrics"
	"github.com/pmoscode/SerMon/server/internal/domain/alert"
	"github.com/pmoscode/SerMon/server/internal/domain/anomaly"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/metric"
)

// Rule types (KONZEPT §12.2, M2-03): threshold, rate, absence, state and prediction. Each is an
// Evaluator over the metrics of the organization's nodes; none takes a free query. Ratios are
// compared as 0..1 (the catalog stores them in ppm).

// maxWindow bounds windows and lookbacks.
const maxWindow = 7 * 24 * time.Hour

// SeriesSpec selects one series per node and dimension: the metric, a label filter, the labels
// that split instances (dimensions) and excluded label values (glob patterns, e.g. /dev/*).
// Filter and dimensions together must name every label of the metric.
type SeriesSpec struct {
	Metric     string
	Labels     metrics.Labels
	Dimensions []string
	Exclude    map[string][]string
}

func (s SeriesSpec) validate() (metric.Definition, error) {
	def, ok := metric.Lookup(s.Metric)
	if !ok {
		return metric.Definition{}, fmt.Errorf("%w: unknown metric %q", alert.ErrInvalidRule, s.Metric)
	}
	covered := map[string]bool{}
	for name := range s.Labels {
		covered[name] = true
	}
	for _, name := range s.Dimensions {
		if covered[name] {
			return metric.Definition{}, fmt.Errorf("%w: label %q is both filter and dimension", alert.ErrInvalidRule, name)
		}
		covered[name] = true
	}
	for name := range s.Exclude {
		if !slices.Contains(s.Dimensions, name) {
			return metric.Definition{}, fmt.Errorf("%w: exclusions apply to dimensions, %q is none", alert.ErrInvalidRule, name)
		}
		for _, pattern := range s.Exclude[name] {
			if _, err := path.Match(pattern, ""); err != nil {
				return metric.Definition{}, fmt.Errorf("%w: bad pattern %q", alert.ErrInvalidRule, pattern)
			}
		}
	}
	for name := range covered {
		if !slices.Contains(def.Labels, name) {
			return metric.Definition{}, fmt.Errorf("%w: %s has no label %q", alert.ErrInvalidRule, s.Metric, name)
		}
	}
	if len(covered) != len(def.Labels) {
		return metric.Definition{}, fmt.Errorf("%w: %s has the labels %v; filter or split by each of them", alert.ErrInvalidRule, s.Metric, def.Labels)
	}
	return def, nil
}

// dimension returns the instance's dimension key, false if the series is excluded.
func (s SeriesSpec) dimension(labels metrics.Labels) (string, bool) {
	if len(s.Dimensions) == 0 {
		return "", true
	}
	dims := metrics.Labels{}
	for _, name := range s.Dimensions {
		value := labels[name]
		for _, pattern := range s.Exclude[name] {
			if ok, _ := path.Match(pattern, value); ok {
				return "", false
			}
		}
		dims[name] = value
	}
	return dims.Key(), true
}

// series is one instance's points.
type series struct {
	node      identity.NodeID
	dimension string
	points    []metrics.Point
}

// query reads the spec's series of all nodes between from and now (in chunks of MaxNodes),
// with values scaled from ppm to ratios.
func (s SeriesSpec) query(ctx context.Context, env Env, from time.Time) ([]series, error) {
	def, ok := metric.Lookup(s.Metric)
	if !ok {
		return nil, fmt.Errorf("%w: unknown metric %q", alert.ErrInvalidRule, s.Metric)
	}
	scale := 1.0
	if def.Unit == metric.UnitRatioPPM {
		scale = 1e-6
	}
	var out []series
	for nodes := range slices.Chunk(env.Nodes, metrics.MaxNodes) {
		ids := make([]identity.NodeID, len(nodes))
		for i, n := range nodes {
			ids[i] = n.ID
		}
		found, err := env.Metrics.Query(ctx, env.Scope, metrics.Query{Metric: s.Metric, Nodes: ids, Labels: s.Labels, From: from, To: env.Now, Step: stepFor(env.Now.Sub(from))})
		if err != nil {
			return nil, fmt.Errorf("query %s: %w", s.Metric, err)
		}
		for _, f := range found {
			dim, ok := s.dimension(f.Labels)
			if !ok || len(f.Points) == 0 {
				continue
			}
			points := make([]metrics.Point, len(f.Points))
			for i, p := range f.Points {
				points[i] = metrics.Point{Time: p.Time, Avg: p.Avg * scale, Min: p.Min * scale, Max: p.Max * scale}
			}
			out = append(out, series{node: f.Node, dimension: dim, points: points})
		}
	}
	return out, nil
}

// Windows longer than coarseSpan are read with a step of about coarsePoints points, in whole
// minutes: from the 1-min aggregate instead of the raw table, as rules run every Interval.
const (
	coarseSpan   = time.Hour
	coarsePoints = 288
)

func stepFor(span time.Duration) time.Duration {
	if span <= coarseSpan {
		return 0
	}
	return max(time.Minute, (span / coarsePoints).Truncate(time.Minute))
}

func validateWindow(name string, w time.Duration) error {
	if w <= 0 || w > maxWindow {
		return fmt.Errorf("%w: %s must be between 0 and %v", alert.ErrInvalidRule, name, maxWindow)
	}
	return nil
}

// Aggregate reduces the points of a window to one value.
type Aggregate int

// Aggregates (KONZEPT §12.2 also names sum; a sum over time buckets depends on their size and is
// not offered).
const (
	Avg Aggregate = iota + 1
	Max
	Min
	Last
	// Increase is how much a cumulative counter grew within the window (M2-24); a drop (the agent
	// restarted) starts again from 0.
	Increase
)

func (a Aggregate) of(points []metrics.Point) float64 {
	switch a {
	case Max:
		v := math.Inf(-1)
		for _, p := range points {
			v = math.Max(v, p.Max)
		}
		return v
	case Min:
		v := math.Inf(1)
		for _, p := range points {
			v = math.Min(v, p.Min)
		}
		return v
	case Last:
		return points[len(points)-1].Avg
	case Increase:
		var sum float64
		for i := 1; i < len(points); i++ {
			// Max is the counter at the end of the bucket (it only grows within one).
			if d := points[i].Max - points[i-1].Max; d >= 0 {
				sum += d
			} else {
				sum += points[i].Max
			}
		}
		return sum
	case Avg:
		fallthrough
	default:
		var sum float64
		for _, p := range points {
			sum += p.Avg
		}
		return sum / float64(len(points))
	}
}

// ThresholdRule compares an aggregate of a metric over a window with the thresholds; with
// RelativeTo the aggregate of a second metric with the same labels and unit divides it (inodes
// used / total). Complement compares 1 − a ratio instead, point by point before the aggregate: the
// CPU's use from its idle time, so the alert shows the use.
type ThresholdRule struct {
	Series     SeriesSpec
	RelativeTo string
	Complement bool
	Aggregate  Aggregate
	Window     time.Duration
	Thresholds alert.Thresholds
}

// complement turns ratios into their rest; minimum and maximum swap.
func complement(found []series) {
	for _, s := range found {
		for i, p := range s.points {
			s.points[i] = metrics.Point{Time: p.Time, Avg: 1 - p.Avg, Min: 1 - p.Max, Max: 1 - p.Min}
		}
	}
}

// relative checks a metric to divide by: same labels, same unit as def.
func relative(name string, def metric.Definition, ok func(metric.Unit) bool) error {
	rel, found := metric.Lookup(name)
	if !found || !slices.Equal(rel.Labels, def.Labels) || !ok(rel.Unit) {
		return fmt.Errorf("%w: relative_to %q must be a metric with the labels and kind of %s", alert.ErrInvalidRule, name, def.Name)
	}
	return nil
}

// value is the reduced value of one instance.
type value struct {
	node      identity.NodeID
	dimension string
	v         float64
}

func reduce(found []series, aggregate Aggregate, factor float64) []value {
	out := make([]value, len(found))
	for i, s := range found {
		out[i] = value{node: s.node, dimension: s.dimension, v: aggregate.of(s.points) * factor}
	}
	return out
}

// divideBy divides each value by the matching total; values without a total drop out, as do
// values over a zero total – unless both are zero (no traffic, no errors).
func divideBy(values, totals []value) []value {
	base := make(map[string]float64, len(totals))
	for _, t := range totals {
		base[t.node.String()+"|"+t.dimension] = t.v
	}
	out := make([]value, 0, len(values))
	for _, v := range values {
		total, ok := base[v.node.String()+"|"+v.dimension]
		switch {
		case !ok:
		case total == 0 && v.v == 0:
			out = append(out, value{node: v.node, dimension: v.dimension, v: 0})
		case total == 0:
		default:
			out = append(out, value{node: v.node, dimension: v.dimension, v: v.v / total})
		}
	}
	return out
}

func results(values []value, th alert.Thresholds) []Result {
	out := make([]Result, len(values))
	for i, v := range values {
		out[i] = Result{Node: v.node, Dimension: v.dimension, Observation: th.Evaluate(v.v)}
	}
	return out
}

// relativeSeries reads the series of the relative metric with the spec's filter and dimensions.
func (s SeriesSpec) relativeSeries(ctx context.Context, env Env, metricName string, from time.Time) ([]series, error) {
	spec := s
	spec.Metric = metricName
	return spec.query(ctx, env, from)
}

// Validate checks the rule against the metric catalog.
func (r ThresholdRule) Validate() error {
	def, err := r.Series.validate()
	if err != nil {
		return err
	}
	if r.RelativeTo != "" {
		if err := relative(r.RelativeTo, def, func(u metric.Unit) bool { return u == def.Unit }); err != nil {
			return err
		}
	}
	if r.Aggregate < Avg || r.Aggregate > Increase {
		return fmt.Errorf("%w: aggregate must be avg, max, min, last or increase", alert.ErrInvalidRule)
	}
	if r.Aggregate == Increase && r.RelativeTo != "" {
		return fmt.Errorf("%w: increase takes no relative_to", alert.ErrInvalidRule)
	}
	if r.Complement && (def.Unit != metric.UnitRatioPPM || r.RelativeTo != "" || r.Aggregate == Increase) {
		return fmt.Errorf("%w: complement takes a ratio, without relative_to and increase", alert.ErrInvalidRule)
	}
	if err := validateWindow("window", r.Window); err != nil {
		return err
	}
	return r.Thresholds.Validate()
}

// Evaluate implements Evaluator.
func (r ThresholdRule) Evaluate(ctx context.Context, env Env) ([]Result, error) {
	from := env.Now.Add(-r.Window)
	found, err := r.Series.query(ctx, env, from)
	if err != nil {
		return nil, err
	}
	if r.Complement {
		complement(found)
	}
	values := reduce(found, r.Aggregate, 1)
	if r.RelativeTo != "" {
		totals, err := r.Series.relativeSeries(ctx, env, r.RelativeTo, from)
		if err != nil {
			return nil, err
		}
		values = divideBy(values, reduce(totals, r.Aggregate, 1))
	}
	return results(values, r.Thresholds), nil
}

// AnomalyMetric is the anomaly rate of a node the worker writes (ADR 0037).
const AnomalyMetric = "sermon_anomaly_rate_ratio"

// AnomalyRule compares a node's anomaly rate (0..1) over a window (M4-24). Nodes still learning
// are left out, even if a rate reached the store some other way (KONZEPT §13).
type AnomalyRule struct {
	Aggregate  Aggregate
	Window     time.Duration
	Thresholds alert.Thresholds
}

func (r AnomalyRule) threshold() ThresholdRule {
	return ThresholdRule{Series: SeriesSpec{Metric: AnomalyMetric}, Aggregate: r.Aggregate, Window: r.Window, Thresholds: r.Thresholds}
}

// Validate checks the rule.
func (r AnomalyRule) Validate() error {
	if r.Aggregate != Avg && r.Aggregate != Max {
		return fmt.Errorf("%w: an anomaly rule aggregates with avg or max", alert.ErrInvalidRule)
	}
	return r.threshold().Validate()
}

// Evaluate implements Evaluator.
func (r AnomalyRule) Evaluate(ctx context.Context, env Env) ([]Result, error) {
	learnt := make([]fleet.Node, 0, len(env.Nodes))
	for _, n := range env.Nodes {
		if !env.Now.Before(n.LearningSince.Add(anomaly.Learning)) {
			learnt = append(learnt, n)
		}
	}
	env.Nodes = learnt
	if len(learnt) == 0 {
		return nil, nil
	}
	return r.threshold().Evaluate(ctx, env)
}

// RateRule compares the average of a per-second metric over a window, per second or per minute
// (Per), or relative to another metric with the same labels (errors per packet). MinRate is the
// average rate of the metric itself below which a relative rule stays calm: a few drops on a quiet
// interface are a large share but no problem.
type RateRule struct {
	Series     SeriesSpec
	Per        time.Duration // 0 or a second: per second; a minute: per minute
	RelativeTo string
	MinRate    float64 // per second; 0: none (only with RelativeTo)
	Window     time.Duration
	Thresholds alert.Thresholds
}

func isRate(u metric.Unit) bool {
	return u == metric.UnitPerSecond || u == metric.UnitBytesPerSecond || u == metric.UnitBitsPerSecond || u == metric.UnitPagesPerSecond
}

// Validate checks the rule against the metric catalog.
func (r RateRule) Validate() error {
	def, err := r.Series.validate()
	if err != nil {
		return err
	}
	if !isRate(def.Unit) {
		return fmt.Errorf("%w: %s is no rate", alert.ErrInvalidRule, def.Name)
	}
	if r.Per != 0 && r.Per != time.Second && r.Per != time.Minute {
		return fmt.Errorf("%w: per must be a second or a minute", alert.ErrInvalidRule)
	}
	if r.RelativeTo != "" {
		if err := relative(r.RelativeTo, def, isRate); err != nil {
			return err
		}
		if r.Per != 0 {
			return fmt.Errorf("%w: per does not apply to a rate relative to another", alert.ErrInvalidRule)
		}
	}
	if math.IsNaN(r.MinRate) || math.IsInf(r.MinRate, 0) || r.MinRate < 0 {
		return fmt.Errorf("%w: the minimum rate must be a finite rate, not negative", alert.ErrInvalidRule)
	}
	if r.MinRate != 0 && r.RelativeTo == "" {
		return fmt.Errorf("%w: a minimum rate only applies to a rate relative to another", alert.ErrInvalidRule)
	}
	if err := validateWindow("window", r.Window); err != nil {
		return err
	}
	return r.Thresholds.Validate()
}

// Evaluate implements Evaluator.
func (r RateRule) Evaluate(ctx context.Context, env Env) ([]Result, error) {
	from := env.Now.Add(-r.Window)
	found, err := r.Series.query(ctx, env, from)
	if err != nil {
		return nil, err
	}
	factor := 1.0
	if r.Per == time.Minute {
		factor = 60
	}
	rates := reduce(found, Avg, factor)
	if r.RelativeTo != "" {
		totals, err := r.Series.relativeSeries(ctx, env, r.RelativeTo, from)
		if err != nil {
			return nil, err
		}
		out := results(divideBy(rates, reduce(totals, Avg, 1)), r.Thresholds)
		calmBelow(out, rates, r.MinRate)
		return out, nil
	}
	return results(rates, r.Thresholds), nil
}

// calmBelow turns the results whose own rate lies below minimum into calm ones that resolve a
// firing alert; they keep their value.
func calmBelow(out []Result, rates []value, minimum float64) {
	if minimum <= 0 {
		return
	}
	below := make(map[string]bool, len(rates))
	for _, r := range rates {
		below[r.node.String()+"|"+r.dimension] = r.v < minimum
	}
	for i, r := range out {
		if below[r.Node.String()+"|"+r.Dimension] {
			out[i].Observation = alert.Observation{Level: alert.LevelOK, Cleared: true, Value: r.Observation.Value}
		}
	}
}

// nodeFilter is an evaluator that applies to some nodes only.
type nodeFilter interface{ appliesTo(fleet.Node) bool }

// AppliesTo reports whether the rule applies to the node. "Node offline" and "reboot detected"
// need a node that always runs: for a node with online windows they are the normal course
// (ADR 0048); the window rule needs online windows.
func AppliesTo(e Evaluator, n fleet.Node) bool {
	f, ok := e.(nodeFilter)
	return !ok || f.appliesTo(n)
}

func (AbsenceRule) appliesTo(n fleet.Node) bool { return !n.Scheduled() }

// AbsenceRule compares the seconds since a node's last contact with the thresholds (node offline).
// A node that never connected yields nothing.
type AbsenceRule struct {
	Thresholds alert.Thresholds
}

// Validate checks the thresholds.
func (r AbsenceRule) Validate() error {
	return r.Thresholds.Validate()
}

// Evaluate implements Evaluator.
func (r AbsenceRule) Evaluate(_ context.Context, env Env) ([]Result, error) {
	out := make([]Result, 0, len(env.Nodes))
	for _, n := range env.Nodes {
		if n.LastSeenAt == nil {
			continue
		}
		age := math.Max(0, env.Now.Sub(*n.LastSeenAt).Seconds())
		out = append(out, Result{Node: n.ID, Observation: r.Thresholds.Evaluate(math.Round(age))})
	}
	return out, nil
}

// WindowRule checks the online windows of nodes that run only at times (V1.1-02, ADR 0048): a
// node that has not reported since the start of its last ended window missed it. The value is the
// seconds since its last contact; its next contact ends the alert. Stateless: a window that ended
// while the server was down counts as well. Windows that began before the last change of the
// windows or before the enrollment don't count; a node never seen yields nothing.
type WindowRule struct {
	Thresholds alert.Thresholds
}

// Validate checks the thresholds.
func (r WindowRule) Validate() error {
	return r.Thresholds.Validate()
}

func (WindowRule) appliesTo(n fleet.Node) bool { return n.Scheduled() }

// Evaluate implements Evaluator.
func (r WindowRule) Evaluate(_ context.Context, env Env) ([]Result, error) {
	out := make([]Result, 0, len(env.Nodes))
	for _, n := range env.Nodes {
		if !n.Scheduled() || n.LastSeenAt == nil {
			continue
		}
		if !n.MissedWindow(env.Now) {
			out = append(out, Result{Node: n.ID, Observation: alert.Observation{Level: alert.LevelOK, Cleared: true}})
			continue
		}
		age := math.Max(0, env.Now.Sub(*n.LastSeenAt).Seconds())
		out = append(out, Result{Node: n.ID, Observation: r.Thresholds.Evaluate(math.Round(age))})
	}
	return out, nil
}

// stateLookback is how far back a state rule reads the latest value.
const stateLookback = 5 * time.Minute

// StateRule compares the latest value of a discrete metric (0/1 and the like) with the thresholds.
// With Seen, an instance only counts if the condition held at some point within SeenWindow
// (interface down that was up before; unused ports never alert).
type StateRule struct {
	Series     SeriesSpec
	Thresholds alert.Thresholds
	Seen       *alert.Condition
	SeenWindow time.Duration
}

// Validate checks the rule against the metric catalog.
func (r StateRule) Validate() error {
	if _, err := r.Series.validate(); err != nil {
		return err
	}
	if r.Seen != nil {
		if err := validateWindow("seen window", r.SeenWindow); err != nil {
			return err
		}
	}
	return r.Thresholds.Validate()
}

// Evaluate implements Evaluator.
func (r StateRule) Evaluate(ctx context.Context, env Env) ([]Result, error) {
	found, err := r.Series.query(ctx, env, env.Now.Add(-stateLookback))
	if err != nil {
		return nil, err
	}
	// What was seen before comes from a coarse history; the current points count as well.
	before := map[string]bool{}
	if r.Seen != nil {
		history, err := r.Series.query(ctx, env, env.Now.Add(-r.SeenWindow))
		if err != nil {
			return nil, err
		}
		for _, h := range history {
			if seen(*r.Seen, h.points) {
				before[h.node.String()+"|"+h.dimension] = true
			}
		}
	}
	out := make([]Result, 0, len(found))
	for _, s := range found {
		last := s.points[len(s.points)-1]
		if r.Seen != nil && !before[s.node.String()+"|"+s.dimension] && !seen(*r.Seen, s.points) {
			out = append(out, Result{Node: s.node, Dimension: s.dimension, Observation: alert.Observation{Level: alert.LevelOK, Cleared: true, Value: last.Avg}})
			continue
		}
		out = append(out, Result{Node: s.node, Dimension: s.dimension, Observation: r.Thresholds.Evaluate(last.Avg)})
	}
	return out, nil
}

func seen(c alert.Condition, points []metrics.Point) bool {
	for _, p := range points {
		if c.Holds(p.Max) || c.Holds(p.Min) {
			return true
		}
	}
	return false
}

// Trend needs at least this many points over this span; the forecast looks this far ahead.
const (
	minTrendPoints  = 6
	minTrendSpan    = time.Hour
	forecastHorizon = 30 * 24 * time.Hour
)

// PredictionRule compares the hours until a falling metric reaches zero (linear trend over
// Lookback, e.g. available bytes of a file system) with the thresholds. A flat or rising trend
// is no risk; too little history yields no data.
type PredictionRule struct {
	Series     SeriesSpec
	Lookback   time.Duration
	Thresholds alert.Thresholds
}

// Validate checks the rule against the metric catalog.
func (r PredictionRule) Validate() error {
	if _, err := r.Series.validate(); err != nil {
		return err
	}
	if r.Lookback < 2*minTrendSpan || r.Lookback > maxWindow {
		return fmt.Errorf("%w: lookback must be between %v and %v", alert.ErrInvalidRule, 2*minTrendSpan, maxWindow)
	}
	return r.Thresholds.Validate()
}

// Evaluate implements Evaluator.
func (r PredictionRule) Evaluate(ctx context.Context, env Env) ([]Result, error) {
	found, err := r.Series.query(ctx, env, env.Now.Add(-r.Lookback))
	if err != nil {
		return nil, err
	}
	out := make([]Result, 0, len(found))
	for _, s := range found {
		if len(s.points) < minTrendPoints || s.points[len(s.points)-1].Time.Sub(s.points[0].Time) < minTrendSpan {
			out = append(out, Result{Node: s.node, Dimension: s.dimension, Observation: alert.Observation{NoData: true}})
			continue
		}
		hours := forecastHorizon.Hours() // beyond the horizon: no risk
		if at, ok := fleet.FullAt(s.points, env.Now, forecastHorizon); ok {
			hours = at.Sub(env.Now).Hours()
		}
		out = append(out, Result{Node: s.node, Dimension: s.dimension, Observation: r.Thresholds.Evaluate(math.Round(hours*10) / 10)})
	}
	return out, nil
}
