package liveview

import (
	"context"
	"fmt"
	"regexp"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/metrics"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// MetricReader reads metrics within a scope (metrics.Reader).
type MetricReader interface {
	Query(ctx context.Context, scope tenant.Scope, q metrics.Query) ([]metrics.Series, error)
}

// MetricContainerNames names containers from the metrics of the module docker_socket: its
// series carry the short ID of docker ps (as the agent reads it from a process's cgroup) and the
// name. The recent minutes come from the ring buffer; only without them it reads the store,
// coarsely, for a module measuring less often.
type MetricContainerNames struct {
	reader MetricReader
	now    func() time.Time
}

const (
	namesMetric = "sermon_docker_socket_running"
	// namesRecent stays within the ring buffer, whatever the clock did meanwhile.
	namesRecent = metrics.RingSpan - time.Minute
	// namesOlder covers the module's longest interval (1 h) with a margin.
	namesOlder = 2 * time.Hour
	// maxNames bounds the names of a node (the module reports at most 60 containers).
	maxNames = 100
)

var shortID = regexp.MustCompile(`^[0-9a-f]{12}$`)

// NewMetricContainerNames returns the namer; now is the server clock.
func NewMetricContainerNames(reader MetricReader, now func() time.Time) *MetricContainerNames {
	return &MetricContainerNames{reader: reader, now: now}
}

// ContainerNames implements ContainerNamer.
func (m *MetricContainerNames) ContainerNames(ctx context.Context, scope tenant.Scope, node identity.NodeID) (map[string]string, error) {
	now := m.now()
	q := metrics.Query{Metric: namesMetric, Nodes: []identity.NodeID{node}, From: now.Add(-namesRecent), To: now}
	series, err := m.reader.Query(ctx, scope, q)
	if err != nil {
		return nil, fmt.Errorf("recent container names: %w", err)
	}
	if len(series) == 0 {
		q.From, q.Step = now.Add(-namesOlder), time.Hour
		if series, err = m.reader.Query(ctx, scope, q); err != nil {
			return nil, fmt.Errorf("container names: %w", err)
		}
	}
	return namesOf(series), nil
}

// namesOf maps the short IDs to their names; a renamed container keeps its latest name.
func namesOf(series []metrics.Series) map[string]string {
	names := map[string]string{}
	seen := map[string]time.Time{}
	for _, s := range series {
		id, name := s.Labels["container"], s.Labels["name"]
		if !shortID.MatchString(id) || name == "" || len(s.Points) == 0 {
			continue
		}
		at := s.Points[len(s.Points)-1].Time
		if last, ok := seen[id]; ok && !at.After(last) {
			continue
		}
		if _, ok := names[id]; !ok && len(names) >= maxNames {
			continue
		}
		names[id], seen[id] = name, at
	}
	return names
}
