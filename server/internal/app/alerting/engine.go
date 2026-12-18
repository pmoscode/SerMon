// Package alerting runs the alert engine (KONZEPT §12.1, M2-02): every Interval each server
// instance tries to lease the organizations that have rules; the holder evaluates their rules
// in the organization's scope, feeds the results into the state machine of domain/alert and
// stores changed instances together with their history in one transaction. A stopped instance's
// organizations are taken over once its lease expires.
package alerting

import (
	"cmp"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"sync/atomic"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/fleet"
	"github.com/pmoscode/SerMon/server/internal/app/metrics"
	"github.com/pmoscode/SerMon/server/internal/domain/alert"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/secevent"
	"github.com/pmoscode/SerMon/server/internal/domain/tag"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

const (
	// Interval is how often the rules are evaluated.
	Interval = 10 * time.Second
	// LeaseDuration is how long an instance holds an organization without renewing it.
	LeaseDuration = 3 * Interval
	// OrgBudget bounds one organization's evaluation, so a slow one (many rules with long
	// windows) holds up the others only so long – well within the lease (M2-38).
	OrgBudget = 2 * Interval
)

// ErrLeaseLost means another instance took the organization during the round; its results are dropped
// so two instances never both store and notify (fencing, M2-38).
var ErrLeaseLost = errors.New("alert lease lost")

// Result is what an evaluation found for one instance of a rule.
type Result struct {
	Node        identity.NodeID
	Dimension   string // labels key of the dimension (mountpoint, interface); empty if none
	Observation alert.Observation
}

// Querier reads metrics within a scope (metrics.Reader).
type Querier interface {
	Query(ctx context.Context, scope tenant.Scope, q metrics.Query) ([]metrics.Series, error)
}

// Env is what an evaluator sees: the organization's scope, its nodes, the time, the metrics and
// the security events, and the rule's open instances.
type Env struct {
	Scope   tenant.Scope
	Nodes   []fleet.Node
	Now     time.Time
	Metrics Querier
	Events  EventReader
	// Open are the stored instances of the rule: event rules report those without events as zero.
	Open []alert.Key
}

// Evaluator evaluates one rule for the nodes of an organization (the rule types, M2-03).
type Evaluator interface {
	Evaluate(ctx context.Context, env Env) ([]Result, error)
}

// Rule is a rule ready for evaluation.
type Rule struct {
	ID     alert.RuleID
	Timing alert.Timing
	// Groups limits the rule to nodes of these groups; empty: all nodes of the organization.
	Groups []tenant.GroupID
	// Tags limits it to nodes that carry all of them (M2-29); empty: no limit.
	Tags tag.Tags
	// Module limits it to nodes running the module (M5-20, ADR 0039); empty: no limit.
	Module    string
	Evaluator Evaluator
}

// Nodes returns the nodes the rule applies to.
func (r Rule) Nodes(all []fleet.Node) []fleet.Node {
	if len(r.Groups) == 0 && len(r.Tags) == 0 && r.Module == "" {
		return all
	}
	var out []fleet.Node
	for _, n := range all {
		if (len(r.Groups) == 0 || slices.Contains(r.Groups, n.Group)) && r.Tags.Selects(n.Tags) &&
			(r.Module == "" || slices.Contains(n.Modules, r.Module)) {
			out = append(out, n)
		}
	}
	return out
}

// RuleSource returns the rules of an organization (defaults with its overrides, M2-04).
type RuleSource interface {
	Rules(ctx context.Context, org tenant.OrgID) ([]Rule, error)
}

// Record is one transition of an instance, for the history and the notifications.
type Record struct {
	Key        alert.Key
	Transition alert.Transition
}

// Store persists instances and history; Instances and Save run in the organization's scope.
type Store interface {
	// Organizations returns all organizations (instance-level).
	Organizations(ctx context.Context) ([]tenant.OrgID, error)
	// Lease gives holder the organization until until, if nobody else holds it at now.
	Lease(ctx context.Context, org tenant.OrgID, holder string, now, until time.Time) (bool, error)
	Instances(ctx context.Context, scope tenant.Scope) ([]alert.Instance, error)
	// Save writes changed instances, deletes removed ones and appends the history – together, and
	// only while holder still holds the organization's lease at now (ErrLeaseLost otherwise).
	Save(ctx context.Context, scope tenant.Scope, holder string, now time.Time, changed []alert.Instance, removed []alert.Key, history []Record) error
}

// Round is what one evaluation of an organization leaves for the routing: the stored
// transitions, the instances after it (for repeats and escalations) and the nodes.
type Round struct {
	Org       tenant.OrgID
	Now       time.Time
	Records   []Record
	Instances []alert.Instance
	Nodes     []fleet.Node
	// Partial rounds come from the API (an acknowledgement): the routing sends their records only.
	Partial bool
}

// Sink receives every round of an organization this engine holds, after the changes are stored
// (routing and notifiers, M2-14).
type Sink interface {
	Deliver(ctx context.Context, r Round)
}

// Stats are counters for the server's own metrics.
type Stats struct {
	Rounds, Evaluations, Transitions, RuleErrors, OrgErrors atomic.Uint64
	// EventReadsTruncated counts reads of an event rule that hit MaxEventsRead (a flood).
	EventReadsTruncated atomic.Uint64
	// OrgTimeouts counts evaluations that ran out of OrgBudget; LeasesLost rounds dropped because
	// another instance took the lease meanwhile.
	OrgTimeouts, LeasesLost atomic.Uint64
}

// Deps are the engine's collaborators. Holder identifies this server instance (random if empty).
type Deps struct {
	Store   Store
	Rules   RuleSource
	Nodes   fleet.Directory
	Metrics Querier
	Events  EventReader
	Sink    Sink
	Now     func() time.Time
	Holder  string
	Logger  *slog.Logger
	// OrgBudget overrides the default budget of one organization (tests).
	OrgBudget time.Duration
}

// Engine evaluates the rules of the organizations it holds.
type Engine struct {
	d     Deps
	stats Stats
}

// NewEngine returns an engine.
func NewEngine(d Deps) *Engine {
	if d.Holder == "" {
		raw := make([]byte, 8)
		_, _ = rand.Read(raw)
		d.Holder = hex.EncodeToString(raw)
	}
	if d.OrgBudget <= 0 {
		d.OrgBudget = OrgBudget
	}
	return &Engine{d: d}
}

// Stats returns the counters.
func (e *Engine) Stats() *Stats { return &e.stats }

// Run evaluates every Interval until ctx ends.
func (e *Engine) Run(ctx context.Context) error {
	ticker := time.NewTicker(Interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
			e.Round(ctx)
		}
	}
}

// Round evaluates once every organization this instance holds or can lease.
func (e *Engine) Round(ctx context.Context) {
	e.stats.Rounds.Add(1)
	orgs, err := e.d.Store.Organizations(ctx)
	if err != nil {
		e.stats.OrgErrors.Add(1)
		e.d.Logger.ErrorContext(ctx, "alerting: list organizations failed", "error", err)
		return
	}
	for _, org := range orgs {
		budget, cancel := context.WithTimeout(ctx, e.d.OrgBudget)
		err := e.evaluate(budget, org)
		timedOut := errors.Is(budget.Err(), context.DeadlineExceeded)
		cancel()
		switch {
		case errors.Is(err, ErrLeaseLost):
			e.stats.LeasesLost.Add(1)
			e.d.Logger.WarnContext(ctx, "alerting: lease lost during the round, results dropped", "org", org.String())
		case timedOut:
			e.stats.OrgTimeouts.Add(1)
			e.d.Logger.WarnContext(ctx, "alerting: evaluation ran out of its budget", "org", org.String(), "budget", e.d.OrgBudget.String())
		case err != nil:
			e.stats.OrgErrors.Add(1)
			e.d.Logger.ErrorContext(ctx, "alerting: evaluation failed", "org", org.String(), "error", err)
		}
	}
}

func (e *Engine) evaluate(ctx context.Context, org tenant.OrgID) error {
	now := e.d.Now()
	held, err := e.d.Store.Lease(ctx, org, e.d.Holder, now, now.Add(LeaseDuration))
	if err != nil || !held {
		return err //nolint:wrapcheck // logged with the organization
	}
	// Only the holder loads the rules. An organization without rules (all disabled) is still
	// evaluated: its old alerts end.
	rules, err := e.d.Rules.Rules(ctx, org)
	if err != nil {
		return err //nolint:wrapcheck // logged with the organization
	}
	scope, err := tenant.ForAllGroups(org)
	if err != nil {
		return fmt.Errorf("scope: %w", err)
	}
	nodes, err := e.d.Nodes.List(ctx, scope)
	if err != nil {
		return fmt.Errorf("list nodes: %w", err)
	}
	// Deactivated nodes are not evaluated (ADR 0041): their open alerts end below.
	nodes = slices.DeleteFunc(nodes, fleet.Node.Deactivated)
	loaded, err := e.d.Store.Instances(ctx, scope)
	if err != nil {
		return fmt.Errorf("load instances: %w", err)
	}
	instances := make(map[alert.Key]*alert.Instance, len(loaded))
	for i := range loaded {
		if msg := loaded[i].Check(); msg != "" {
			e.d.Logger.WarnContext(ctx, "alerting: inconsistent instance reset", "org", org.String(), "rule", string(loaded[i].Key.Rule), "problem", msg)
			continue
		}
		instances[loaded[i].Key] = &loaded[i]
	}

	open := map[alert.RuleID][]alert.Key{}
	for _, key := range slices.SortedFunc(maps.Keys(instances), compareKeys) {
		open[key.Rule] = append(open[key.Rule], key)
	}
	env := Env{Scope: scope, Nodes: nodes, Now: now, Metrics: e.d.Metrics}
	if e.d.Events != nil {
		env.Events = &roundEvents{reader: e.d.Events, stats: &e.stats, cache: map[string][]secevent.Event{}}
	}
	var changed []alert.Instance
	var removed []alert.Key
	var history []Record
	applies := make(map[alert.RuleID]map[identity.NodeID]bool, len(rules))
	for _, rule := range rules {
		ruleEnv := env
		ruleEnv.Nodes = rule.Nodes(nodes)
		// Online windows (ADR 0048): the open alerts of nodes the rule doesn't apply to end below.
		ruleEnv.Nodes = slices.DeleteFunc(slices.Clone(ruleEnv.Nodes), func(n fleet.Node) bool { return !AppliesTo(rule.Evaluator, n) })
		ruleEnv.Open = open[rule.ID]
		applies[rule.ID] = make(map[identity.NodeID]bool, len(ruleEnv.Nodes))
		for _, n := range ruleEnv.Nodes {
			applies[rule.ID][n.ID] = true
		}
		if len(ruleEnv.Nodes) == 0 {
			continue
		}
		results, err := rule.Evaluator.Evaluate(ctx, ruleEnv)
		if err != nil {
			// One broken rule must not silence the others.
			e.stats.RuleErrors.Add(1)
			e.d.Logger.WarnContext(ctx, "alerting: rule evaluation failed", "org", org.String(), "rule", string(rule.ID), "error", err)
			continue
		}
		e.stats.Evaluations.Add(1)
		for _, r := range results {
			key := alert.Key{Rule: rule.ID, Node: r.Node, Dimension: r.Dimension}
			inst, existed := instances[key]
			if !existed {
				inst = alert.NewInstance(key, now)
			}
			transitions := inst.Observe(r.Observation, now, rule.Timing)
			for _, t := range transitions {
				history = append(history, Record{Key: key, Transition: t})
			}
			switch quiet := inst.State == alert.StateOK && len(inst.Flips) == 0 && !inst.Flapping; {
			case quiet && existed:
				removed = append(removed, key)
			case !quiet && (len(transitions) > 0 || !existed):
				changed = append(changed, *inst)
			}
		}
	}
	// Instances whose rule no longer applies to their node end (disabled, removed, node outside
	// the rule's groups); a failing rule still applies and keeps its alerts.
	for _, key := range slices.SortedFunc(maps.Keys(instances), compareKeys) {
		if applies[key.Rule][key.Node] {
			continue
		}
		for _, t := range instances[key].Retire(now) {
			history = append(history, Record{Key: key, Transition: t})
		}
		removed = append(removed, key)
	}
	if len(changed) > 0 || len(removed) > 0 || len(history) > 0 {
		if err := e.d.Store.Save(ctx, scope, e.d.Holder, e.d.Now(), changed, removed, history); err != nil {
			return fmt.Errorf("save: %w", err)
		}
		e.stats.Transitions.Add(uint64(len(history)))
	}
	if e.d.Sink != nil {
		e.d.Sink.Deliver(ctx, Round{Org: org, Now: now, Records: history, Instances: current(instances, changed, removed), Nodes: nodes})
	}
	return nil
}

// current is the instances after a round: the loaded ones as changed, the new ones, without the
// removed ones.
func current(loaded map[alert.Key]*alert.Instance, changed []alert.Instance, removed []alert.Key) []alert.Instance {
	byKey := make(map[alert.Key]alert.Instance, len(loaded)+len(changed))
	for k, i := range loaded {
		byKey[k] = *i
	}
	for _, i := range changed {
		byKey[i.Key] = i
	}
	for _, k := range removed {
		delete(byKey, k)
	}
	out := make([]alert.Instance, 0, len(byKey))
	for _, k := range slices.SortedFunc(maps.Keys(byKey), compareKeys) {
		out = append(out, byKey[k])
	}
	return out
}

// roundEvents reads the events of one organization's round: rules on the same kind and window
// share one query.
type roundEvents struct {
	reader EventReader
	stats  *Stats
	cache  map[string][]secevent.Event
}

func (r *roundEvents) Received(ctx context.Context, scope tenant.Scope, q EventQuery) ([]secevent.Event, error) {
	ids := make([]string, len(q.Nodes))
	for i, n := range q.Nodes {
		ids[i] = n.String()
	}
	key := fmt.Sprint(scope.OrgID(), q.Kind, q.Since.UnixNano(), q.Limit, ids)
	events, ok := r.cache[key]
	if !ok {
		var err error
		if events, err = r.reader.Received(ctx, scope, q); err != nil {
			return nil, err //nolint:wrapcheck // the rule wraps it
		}
		r.cache[key] = events
	}
	if len(events) >= q.Limit {
		r.stats.EventReadsTruncated.Add(1)
	}
	return events, nil
}

func compareKeys(a, b alert.Key) int {
	return cmp.Or(cmp.Compare(a.Rule, b.Rule), cmp.Compare(a.Node.String(), b.Node.String()), cmp.Compare(a.Dimension, b.Dimension))
}
