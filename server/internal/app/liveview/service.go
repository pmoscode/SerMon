package liveview

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// Bounds of a viewer's stream.
const (
	// RecheckEvery checks the session, the node's visibility and the switch again.
	RecheckEvery = 30 * time.Second
	// MaxDuration ends a stream; the client opens a new one.
	MaxDuration = 15 * time.Minute
)

// NamesEvery is how long the names of a node's containers are kept before they are read again.
const NamesEvery = 30 * time.Second

// ContainerNamer reads the names of a node's containers by their short ID (12 hex characters),
// e.g. from the metrics of the module docker_socket (MetricContainerNames).
type ContainerNamer interface {
	ContainerNames(ctx context.Context, scope tenant.Scope, node identity.NodeID) (map[string]string, error)
}

// Containers are the names of a node's containers at one time, shared read-only by its viewers.
type Containers struct {
	At    time.Time
	Names map[string]string
}

// Name returns the name of the container with the short ID; false without one (also on nil).
func (c *Containers) Name(id string) (string, bool) {
	if c == nil || id == "" {
		return "", false
	}
	name, ok := c.Names[id]
	return name, ok
}

// Directory finds a node within a scope (postgres.FleetStore).
type Directory interface {
	// NodeGroup returns the node's group; false if the scope doesn't see the node.
	NodeGroup(ctx context.Context, scope tenant.Scope, node identity.NodeID) (tenant.GroupID, bool, error)
}

// Settings reads the organization's switch for command lines.
type Settings interface {
	HideCommandLines(ctx context.Context, scope tenant.Scope) (bool, error)
}

// Service is the use case of the viewers.
type Service struct {
	hub       *Hub
	directory Directory
	settings  Settings
	policy    authz.Policy
	now       func() time.Time
	recheck   time.Duration
	namer     ContainerNamer

	mu    sync.Mutex
	names map[nodeKey]*namesEntry
}

type nodeKey struct {
	org  tenant.OrgID
	node identity.NodeID
}

// namesEntry holds the last names of a node; its lock lets the viewers of the node wait for one
// lookup instead of each reading them.
type namesEntry struct {
	mu    sync.Mutex
	tried time.Time
	last  *Containers
}

// Option configures the service.
type Option func(*Service)

// WithClock sets the clock (tests).
func WithClock(now func() time.Time) Option { return func(s *Service) { s.now = now } }

// WithContainers names the containers of the processes (V1-31).
func WithContainers(n ContainerNamer) Option { return func(s *Service) { s.namer = n } }

// WithRecheck sets the interval of the rechecks (tests).
func WithRecheck(d time.Duration) Option { return func(s *Service) { s.recheck = d } }

// NewService returns the service.
func NewService(hub *Hub, directory Directory, settings Settings, policy authz.Policy, opts ...Option) *Service {
	s := &Service{
		hub: hub, directory: directory, settings: settings, policy: policy, now: time.Now, recheck: RecheckEvery,
		names: map[nodeKey]*namesEntry{},
	}
	for _, opt := range opts {
		opt(s)
	}
	return s
}

// Run maintains the hub until ctx ends.
func (s *Service) Run(ctx context.Context) error {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
			s.hub.Maintain(s.now())
		}
	}
}

// access returns the scope and whether the caller gets no command lines, if it may watch the
// node: access.ErrForbidden without use_live_view, access.ErrNotFound for a node it doesn't see.
// Command lines are hidden by the organization's switch and for callers who may not read the
// node's logs (viewers of an organization without logs for viewers, M3-29): they carry the same
// kind of data.
func (s *Service) access(ctx context.Context, c access.Caller, node identity.NodeID) (tenant.Scope, bool, error) {
	scope, err := s.policy.ScopeForAction(c.Principal, authz.UseLiveView)
	if err != nil || (!scope.AllGroups() && len(scope.Groups()) == 0) {
		return tenant.Scope{}, false, access.ErrForbidden
	}
	group, found, err := s.directory.NodeGroup(ctx, scope, node)
	if err != nil {
		return tenant.Scope{}, false, fmt.Errorf("visible node: %w", err)
	}
	if !found {
		return tenant.Scope{}, false, access.ErrNotFound
	}
	hide, err := s.settings.HideCommandLines(ctx, scope)
	if err != nil {
		return tenant.Scope{}, false, fmt.Errorf("live view settings: %w", err)
	}
	if !s.policy.Allowed(c.Principal, authz.ViewLogs, authz.InGroup(scope.OrgID(), group)) {
		hide = true
	}
	return scope, hide, nil
}

// Watch sends the frames of the node's live view until ctx ends, MaxDuration is over or the agent
// refuses. Every recheck runs recheck (the caller's session) and checks access and the switch
// again: a lost right ends with its error, a changed switch normally (the client reconnects).
func (s *Service) Watch(ctx context.Context, c access.Caller, node identity.NodeID, send func(Frame) error, recheck func() error) error {
	scope, hide, err := s.access(ctx, c, node)
	if err != nil {
		return err
	}
	start := s.now()
	sub := s.hub.Subscribe(scope.OrgID(), node, hide, start)
	defer func() { sub.Close(s.now()) }()
	ticker := time.NewTicker(s.recheck)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return ctx.Err() //nolint:wrapcheck // cancellation by the client
		case frame := <-sub.Frames():
			if frame.Snapshot != nil {
				frame.Containers = s.containers(ctx, scope, node)
			}
			if err := send(frame); err != nil {
				return err
			}
			if frame.Refused != "" {
				return nil
			}
		case <-ticker.C:
			if s.now().Sub(start) >= MaxDuration {
				return nil
			}
			if recheck != nil {
				if err := recheck(); err != nil {
					return err
				}
			}
			_, now, err := s.access(ctx, c, node)
			if err != nil {
				return err
			}
			if now != hide {
				return nil
			}
		}
	}
}

// maxNamesEntries bounds the cache of names; beyond it, the entries not read lately go.
const maxNamesEntries = 256

// containers returns the names of the node's containers, read at most every NamesEvery and
// shared by its viewers. They are an addition: without them (no namer, a failed lookup) the
// processes show their containers' IDs; a failed lookup keeps the last names until the next try.
func (s *Service) containers(ctx context.Context, scope tenant.Scope, node identity.NodeID) *Containers {
	if s.namer == nil {
		return nil
	}
	now := s.now()
	key := nodeKey{org: scope.OrgID(), node: node}
	s.mu.Lock()
	entry, ok := s.names[key]
	if !ok {
		if len(s.names) >= maxNamesEntries {
			for k, e := range s.names {
				if e.mu.TryLock() {
					if now.Sub(e.tried) >= NamesEvery {
						delete(s.names, k)
					}
					e.mu.Unlock()
				}
			}
		}
		entry = &namesEntry{}
		s.names[key] = entry
	}
	s.mu.Unlock()

	entry.mu.Lock()
	defer entry.mu.Unlock()
	if !entry.tried.IsZero() && now.Sub(entry.tried) < NamesEvery {
		return entry.last
	}
	entry.tried = now
	names, err := s.namer.ContainerNames(ctx, scope, node)
	if err == nil {
		entry.last = &Containers{At: now, Names: names}
	}
	return entry.last
}
