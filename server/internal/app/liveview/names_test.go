package liveview_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/liveview"
	"github.com/pmoscode/SerMon/server/internal/app/metrics"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// reader answers from fixed series per span of the query and records the queries.
type reader struct {
	recent, older []metrics.Series
	err           error
	queries       []metrics.Query
}

func (r *reader) Query(_ context.Context, scope tenant.Scope, q metrics.Query) ([]metrics.Series, error) {
	if !scope.Valid() {
		return nil, errors.New("query without scope")
	}
	r.queries = append(r.queries, q)
	if r.err != nil {
		return nil, r.err
	}
	if q.To.Sub(q.From) <= metrics.RingSpan {
		return r.recent, nil
	}
	return r.older, nil
}

func running(id, name string, at time.Time) metrics.Series {
	return metrics.Series{
		Node: node, Labels: metrics.Labels{"container": id, "name": name},
		Points: []metrics.Point{{Time: at, Avg: 1, Min: 1, Max: 1}},
	}
}

func TestMetricContainerNames_FromTheModuleDockerSocket(t *testing.T) {
	scope, _ := tenant.ForAllGroups(org)
	r := &reader{recent: []metrics.Series{
		running("3f2a9c1b7d4e", "jdownloader", t0.Add(-time.Minute)),
		// Renamed: the latest name counts.
		running("0123456789ab", "old", t0.Add(-5*time.Minute)),
		running("0123456789ab", "minecraft", t0.Add(-time.Minute)),
		// Not a short ID of docker ps, or without a name: left out.
		running("3F2A9C1B7D4E", "upper", t0),
		running("3f2a9c1b", "short", t0),
		running("aaaaaaaaaaaa", "", t0),
	}}
	names, err := liveview.NewMetricContainerNames(r, func() time.Time { return t0 }).ContainerNames(context.Background(), scope, node)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"3f2a9c1b7d4e": "jdownloader", "0123456789ab": "minecraft"}
	if len(names) != len(want) || names["3f2a9c1b7d4e"] != "jdownloader" || names["0123456789ab"] != "minecraft" {
		t.Errorf("names = %v, want %v", names, want)
	}
	if len(r.queries) != 1 {
		t.Fatalf("queries = %+v, want one", r.queries)
	}
	if q := r.queries[0]; q.Metric != "sermon_docker_socket_running" || len(q.Nodes) != 1 || q.Nodes[0] != node ||
		!q.To.Equal(t0) || t0.Sub(q.From) >= metrics.RingSpan {
		t.Errorf("queries = %+v, want the node's recent minutes (from the ring buffer)", r.queries)
	}
}

// A module measuring less often than the ring buffer holds is found in the store.
func TestMetricContainerNames_LooksFurtherBackWithoutRecentNames(t *testing.T) {
	scope, _ := tenant.ForAllGroups(org)
	r := &reader{older: []metrics.Series{running("3f2a9c1b7d4e", "jdownloader", t0.Add(-40*time.Minute))}}
	names, err := liveview.NewMetricContainerNames(r, func() time.Time { return t0 }).ContainerNames(context.Background(), scope, node)
	if err != nil || names["3f2a9c1b7d4e"] != "jdownloader" {
		t.Fatalf("names = %v, %v", names, err)
	}
	if len(r.queries) != 2 {
		t.Fatalf("queries = %+v, want a second look", r.queries)
	}
	if r.queries[1].Step < time.Minute || t0.Sub(r.queries[1].From) < time.Hour {
		t.Errorf("queries = %+v, want a coarse second look over hours", r.queries)
	}
	r = &reader{err: errors.New("store down")}
	if _, err := liveview.NewMetricContainerNames(r, func() time.Time { return t0 }).ContainerNames(context.Background(), scope, node); err == nil {
		t.Error("a failed query gave no error")
	}
}

var _ liveview.ContainerNamer = liveview.NewMetricContainerNames(&reader{}, time.Now)
