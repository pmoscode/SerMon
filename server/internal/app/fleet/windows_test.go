package fleet_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/app/fleet"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/role"
	"github.com/pmoscode/SerMon/server/internal/domain/schedule"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

type scheduledNode struct {
	org     tenant.OrgID
	group   tenant.GroupID
	windows schedule.Windows
	setAt   time.Time
}

// windowStore keeps the online windows per node and the audit entries it wrote, like the
// transaction of the Postgres store.
type windowStore struct {
	nodes  map[identity.NodeID]*scheduledNode
	audits []access.AuditEntry
}

func (s *windowStore) SetOnlineWindows(_ context.Context, scope tenant.Scope, node identity.NodeID, w schedule.Windows, at time.Time,
	audit func(tenant.GroupID, schedule.Windows) access.AuditEntry,
) (bool, error) {
	n, ok := s.nodes[node]
	if !ok || n.org != scope.OrgID() || !scope.AllowsGroup(n.group) {
		return false, nil
	}
	s.audits = append(s.audits, audit(n.group, n.windows))
	n.windows, n.setAt = w, at
	return true, nil
}

func nightly() schedule.Windows {
	return schedule.Windows{{Days: []time.Weekday{time.Monday, time.Tuesday}, Start: time.Hour, Duration: 4 * time.Hour, TimeZone: "Europe/Berlin"}}
}

func windowStoreWithNodes() *windowStore {
	weekend := schedule.Windows{{Days: []time.Weekday{time.Saturday}, Start: 22 * time.Hour, Duration: 3 * time.Hour, TimeZone: "UTC"}}
	return &windowStore{nodes: map[identity.NodeID]*scheduledNode{
		webN:   {org: orgA, group: web, windows: weekend},
		dbN:    {org: orgA, group: db},
		otherN: {org: orgB, group: other},
	}}
}

// Online windows (V1.1-02, ADR 0048) turn the offline alerts of a node off: admin on the node's
// group with a fresh step-up, as for tags; everything else changes nothing. A node of another
// group or organization is NOT_FOUND, its existence is not revealed.
func TestWindowSetter_SetOnlineWindows(t *testing.T) {
	adminWeb := authz.Binding{Group: web, Role: role.Admin}
	broken := nightly()
	broken[0].TimeZone = "Mars/Olympus"
	cases := map[string]struct {
		caller  access.Caller
		node    identity.NodeID
		windows schedule.Windows
		want    error
	}{
		"admin of the group":       {callerWith(time.Minute, adminWeb), webN, nightly(), nil},
		"admin of all groups":      {callerWith(time.Minute, authz.Binding{AllGroups: true, Role: role.Admin}), webN, nightly(), nil},
		"stale step-up":            {callerWith(time.Hour, adminWeb), webN, nightly(), access.ErrStepUpRequired},
		"operator":                 {callerWith(time.Minute, authz.Binding{Group: web, Role: role.Operator}), webN, nightly(), access.ErrForbidden},
		"node of another group":    {callerWith(time.Minute, adminWeb), dbN, nightly(), access.ErrNotFound},
		"node of another org":      {callerWith(time.Minute, authz.Binding{AllGroups: true, Role: role.Admin}), otherN, nightly(), access.ErrNotFound},
		"unknown node":             {callerWith(time.Minute, adminWeb), identity.NodeID{9}, nightly(), access.ErrNotFound},
		"invalid windows":          {callerWith(time.Minute, adminWeb), webN, broken, schedule.ErrInvalidWindow},
		"invalid before forbidden": {callerWith(time.Minute, authz.Binding{Group: web, Role: role.Viewer}), webN, broken, schedule.ErrInvalidWindow},
	}
	for name, tc := range cases {
		store := windowStoreWithNodes()
		setter := fleet.NewWindowSetter(store, authz.NewPolicy(), func() time.Time { return now })
		err := setter.SetOnlineWindows(context.Background(), tc.caller, tc.node, tc.windows)
		if !errors.Is(err, tc.want) {
			t.Errorf("%s: SetOnlineWindows = %v, want %v", name, err, tc.want)
			continue
		}
		if tc.want != nil {
			if store.nodes[webN].windows.String() != "sat 22:00+3h UTC" || len(store.audits) != 0 {
				t.Errorf("%s: changed %v, audits %v", name, store.nodes[webN].windows, store.audits)
			}
			continue
		}
		n := store.nodes[tc.node]
		if n.windows.String() != nightly().String() || !n.setAt.Equal(now) {
			t.Errorf("%s: windows %v set at %v", name, n.windows, n.setAt)
		}
		a := store.audits
		if len(a) != 1 || a[0].Action != "node.online_windows_set" || a[0].Target != "node:"+tc.node.String() ||
			a[0].Details["group"] != web.String() || a[0].Details["windows"] != nightly().String() || a[0].Details["previous"] != "sat 22:00+3h UTC" {
			t.Errorf("%s: audit %+v", name, a)
		}
	}
}

// No windows: the node runs all the time again.
func TestWindowSetter_NoWindowsClear(t *testing.T) {
	store := windowStoreWithNodes()
	setter := fleet.NewWindowSetter(store, authz.NewPolicy(), func() time.Time { return now })
	if err := setter.SetOnlineWindows(context.Background(), callerWith(time.Minute, authz.Binding{Group: web, Role: role.Admin}), webN, nil); err != nil {
		t.Fatal(err)
	}
	if len(store.nodes[webN].windows) != 0 || store.audits[0].Details["windows"] != "" {
		t.Errorf("windows %v, audit %+v", store.nodes[webN].windows, store.audits)
	}
}
