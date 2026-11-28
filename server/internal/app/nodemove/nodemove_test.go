package nodemove_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/app/nodemove"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/role"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

var (
	orgA   = tenant.OrgID(uuid.MustParse("0193f5a0-0000-7000-8000-00000000000a"))
	orgB   = tenant.OrgID(uuid.MustParse("0193f5a0-0000-7000-8000-00000000000b"))
	web    = tenant.GroupID(uuid.MustParse("0193f5a0-0000-7000-8000-0000000000aa"))
	db     = tenant.GroupID(uuid.MustParse("0193f5a0-0000-7000-8000-0000000000bb"))
	other  = tenant.GroupID(uuid.MustParse("0193f5a0-0000-7000-8000-0000000000cc"))
	gone   = tenant.GroupID(uuid.MustParse("0193f5a0-0000-7000-8000-0000000000dd"))
	webN   = identity.NodeID(uuid.MustParse("0193f5a0-0000-7000-8000-000000000001"))
	otherN = identity.NodeID(uuid.MustParse("0193f5a0-0000-7000-8000-000000000003"))
	user   = identity.UserID(uuid.MustParse("0193f5a0-0000-7000-8000-0000000000f1"))
	now    = time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC)
)

type node struct {
	org      tenant.OrgID
	group    tenant.GroupID
	hostname string
	due      *time.Time
	updating bool
}

// store behaves like the Postgres store: the node and the target group within the scope's groups,
// the decision and the move in one step, the version raised and one audit entry per move.
type store struct {
	nodes    map[identity.NodeID]*node
	groups   map[tenant.GroupID]tenant.OrgID
	audits   []access.AuditEntry
	versions map[tenant.OrgID]int
	scopes   []tenant.Scope
}

func newStore() *store {
	return &store{
		nodes: map[identity.NodeID]*node{
			webN:   {org: orgA, group: web, hostname: "web-01"},
			otherN: {org: orgB, group: other, hostname: "web-01"},
		},
		groups:   map[tenant.GroupID]tenant.OrgID{web: orgA, db: orgA, other: orgB},
		versions: map[tenant.OrgID]int{},
	}
}

func (s *store) Move(_ context.Context, scope tenant.Scope, id identity.NodeID, to tenant.GroupID, decide func(nodemove.State) (*nodemove.Move, error)) error {
	s.scopes = append(s.scopes, scope)
	n, ok := s.nodes[id]
	if !ok || n.org != scope.OrgID() || !scope.AllowsGroup(n.group) {
		return access.ErrNotFound
	}
	if org, ok := s.groups[to]; !ok || org != scope.OrgID() || !scope.AllowsGroup(to) {
		return access.ErrNotFound
	}
	m, err := decide(nodemove.State{Group: n.group, Hostname: n.hostname, DeletionDueAt: n.due, Updating: n.updating})
	if err != nil || m == nil {
		return err
	}
	n.group = m.To
	s.versions[n.org]++
	s.audits = append(s.audits, m.Audit)
	return nil
}

type agents struct{ changed []tenant.OrgID }

func (a *agents) ConfigChanged(org tenant.OrgID) { a.changed = append(a.changed, org) }

func caller(stepUp time.Duration, org tenant.OrgID, bindings ...authz.Binding) access.Caller {
	return access.Caller{
		Principal: authz.Principal{User: user, Org: org, Bindings: bindings},
		StepUpAt:  now.Add(-stepUp),
	}
}

func fixture() (*store, *agents, *nodemove.Service) {
	s, a := newStore(), &agents{}
	return s, a, nodemove.NewService(s, authz.NewPolicy(), func() time.Time { return now }, a)
}

func TestMove_AdminOfBothGroupsMovesTheNodeWithAuditAndNewConfig(t *testing.T) {
	for name, c := range map[string]access.Caller{
		"admin of both groups": caller(time.Minute, orgA, authz.Binding{Group: web, Role: role.Admin}, authz.Binding{Group: db, Role: role.Admin}),
		"admin of all groups":  caller(time.Minute, orgA, authz.Binding{AllGroups: true, Role: role.Admin}),
	} {
		t.Run(name, func(t *testing.T) {
			s, a, svc := fixture()
			if err := svc.Move(context.Background(), c, webN, db); err != nil {
				t.Fatal(err)
			}
			if s.nodes[webN].group != db {
				t.Fatalf("group = %v, want db", s.nodes[webN].group)
			}
			if s.versions[orgA] != 1 {
				t.Errorf("config version raised %d times, want once", s.versions[orgA])
			}
			if len(a.changed) != 1 || a.changed[0] != orgA {
				t.Errorf("sessions told %v, want orgA once", a.changed)
			}
			want := access.AuditEntry{
				Actor: user, Action: "node.move", Target: "node:" + webN.String(),
				Details: map[string]string{"from": web.String(), "to": db.String(), "hostname": "web-01"},
			}
			if len(s.audits) != 1 || !equalAudit(s.audits[0], want) {
				t.Errorf("audit = %+v, want %+v", s.audits, want)
			}
		})
	}
}

func equalAudit(a, b access.AuditEntry) bool {
	if a.Actor != b.Actor || a.Action != b.Action || a.Target != b.Target || len(a.Details) != len(b.Details) {
		return false
	}
	for k, v := range b.Details {
		if a.Details[k] != v {
			return false
		}
	}
	return true
}

func TestMove_NeedsAdminOnTheOldAndTheNewGroup(t *testing.T) {
	cases := map[string]struct {
		caller access.Caller
		want   error
	}{
		"admin of the old group only": {caller(time.Minute, orgA, authz.Binding{Group: web, Role: role.Admin}), access.ErrForbidden},
		// The node lies outside the caller's groups: as if it didn't exist.
		"admin of the new group only":   {caller(time.Minute, orgA, authz.Binding{Group: db, Role: role.Admin}), access.ErrNotFound},
		"operator of both groups":       {caller(time.Minute, orgA, authz.Binding{AllGroups: true, Role: role.Operator}), access.ErrForbidden},
		"admin of old, operator of new": {caller(time.Minute, orgA, authz.Binding{Group: web, Role: role.Admin}, authz.Binding{Group: db, Role: role.Operator}), access.ErrForbidden},
		"viewer":                        {caller(time.Minute, orgA, authz.Binding{AllGroups: true, Role: role.Viewer}), access.ErrForbidden},
		"no principal":                  {access.Caller{StepUpAt: now}, access.ErrForbidden},
		"aged step-up":                  {caller(16*time.Minute, orgA, authz.Binding{AllGroups: true, Role: role.Admin}), access.ErrStepUpRequired},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			s, a, svc := fixture()
			err := svc.Move(context.Background(), tc.caller, webN, db)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
			if s.nodes[webN].group != web || len(s.audits) != 0 || s.versions[orgA] != 0 || len(a.changed) != 0 {
				t.Errorf("changed: group %v, audits %d, version %d, told %v", s.nodes[webN].group, len(s.audits), s.versions[orgA], a.changed)
			}
		})
	}
}

func TestMove_ForeignNodesAndGroupsAreNotFound(t *testing.T) {
	admin := caller(time.Minute, orgA, authz.Binding{AllGroups: true, Role: role.Admin})
	for name, tc := range map[string]struct {
		node identity.NodeID
		to   tenant.GroupID
	}{
		"node of another organization":  {otherN, db},
		"group of another organization": {webN, other},
		"unknown group":                 {webN, gone},
	} {
		t.Run(name, func(t *testing.T) {
			s, a, svc := fixture()
			if err := svc.Move(context.Background(), admin, tc.node, tc.to); !errors.Is(err, access.ErrNotFound) {
				t.Fatalf("err = %v, want NotFound", err)
			}
			if s.nodes[webN].group != web || s.nodes[otherN].group != other || len(s.audits) != 0 || len(a.changed) != 0 {
				t.Error("something moved")
			}
		})
	}
}

func TestMove_TheScopeIsTheCallersGroupsForMoving(t *testing.T) {
	s, _, svc := fixture()
	c := caller(time.Minute, orgA, authz.Binding{Group: web, Role: role.Admin}, authz.Binding{Group: db, Role: role.Admin},
		authz.Binding{Group: other, Role: role.Viewer})
	if err := svc.Move(context.Background(), c, webN, db); err != nil {
		t.Fatal(err)
	}
	scope := s.scopes[0]
	if scope.OrgID() != orgA || scope.AllGroups() || !scope.AllowsGroup(web) || !scope.AllowsGroup(db) || scope.AllowsGroup(other) {
		t.Errorf("scope = %+v, want the admin groups web and db of orgA", scope)
	}
}

func TestMove_IntoItsOwnGroupChangesNothing(t *testing.T) {
	s, a, svc := fixture()
	if err := svc.Move(context.Background(), caller(time.Minute, orgA, authz.Binding{AllGroups: true, Role: role.Admin}), webN, web); err != nil {
		t.Fatal(err)
	}
	if len(s.audits) != 0 || s.versions[orgA] != 0 || len(a.changed) != 0 {
		t.Errorf("audits %d, version %d, told %v; want nothing", len(s.audits), s.versions[orgA], a.changed)
	}
}

func TestMove_RefusesANodeInAnUpdateOrScheduledForDeletion(t *testing.T) {
	due := now.Add(time.Hour)
	for name, tc := range map[string]struct {
		change func(*node)
		want   error
	}{
		"in an update":              {func(n *node) { n.updating = true }, nodemove.ErrUpdating},
		"scheduled for deletion":    {func(n *node) { n.due = &due }, nodemove.ErrScheduledForDeletion},
		"both: the deletion counts": {func(n *node) { n.due, n.updating = &due, true }, nodemove.ErrScheduledForDeletion},
	} {
		t.Run(name, func(t *testing.T) {
			s, a, svc := fixture()
			tc.change(s.nodes[webN])
			err := svc.Move(context.Background(), caller(time.Minute, orgA, authz.Binding{AllGroups: true, Role: role.Admin}), webN, db)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
			if s.nodes[webN].group != web || len(s.audits) != 0 || len(a.changed) != 0 {
				t.Error("moved anyway")
			}
		})
	}
}
