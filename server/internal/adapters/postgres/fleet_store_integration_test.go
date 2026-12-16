//go:build integration

package postgres_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/pmoscode/SerMon/server/internal/adapters/postgres"
	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/fleet"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/schedule"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

func TestFleetStore_ListsOnlyNodesOfTheScope(t *testing.T) {
	f := setup(t)
	store := postgres.NewFleetStore(open(t, f.appDSN))
	ctx := context.Background()
	nodeA, nodeB := uuid.New(), uuid.New()
	createNode(t, f.db.OwnerDSN, orgA, nodeA)
	createNode(t, f.db.OwnerDSN, orgB, nodeB)

	all, err := tenant.ForAllGroups(tenant.OrgID(orgA))
	if err != nil {
		t.Fatal(err)
	}
	nodes, err := store.List(ctx, all)
	if err != nil {
		t.Fatal(err)
	}
	var group tenant.GroupID
	found := false
	for _, n := range nodes {
		if n.ID == identity.NodeID(nodeB) {
			t.Errorf("org A lists a node of org B")
		}
		if n.ID == identity.NodeID(nodeA) {
			found, group = true, n.Group
			if n.GroupName == "" || n.Hostname != "host" || n.CPUCount != 2 {
				t.Errorf("node = %+v", n)
			}
		}
	}
	if !found {
		t.Fatal("own node missing")
	}

	otherGroup, _ := tenant.ForGroups(tenant.OrgID(orgA), tenant.GroupID(uuid.New()))
	if restricted, err := store.List(ctx, otherGroup); err != nil || len(restricted) != 0 {
		t.Errorf("scope of another group lists %+v, %v", restricted, err)
	}
	if ok, err := store.HasGroup(ctx, all, group); err != nil || !ok {
		t.Errorf("HasGroup(own) = %v, %v", ok, err)
	}
	allB, _ := tenant.ForAllGroups(tenant.OrgID(orgB))
	if ok, err := store.HasGroup(ctx, allB, group); err != nil || ok {
		t.Errorf("HasGroup(foreign) = %v, %v", ok, err)
	}
	// M3-29: one node with its group, only within the scope.
	if g, ok, err := store.NodeGroup(ctx, all, identity.NodeID(nodeA)); err != nil || !ok || g != group {
		t.Errorf("NodeGroup(own) = %v, %v, %v", g, ok, err)
	}
	for name, scope := range map[string]tenant.Scope{"another group": otherGroup, "another organization": allB} {
		if _, ok, err := store.NodeGroup(ctx, scope, identity.NodeID(nodeA)); err != nil || ok {
			t.Errorf("NodeGroup() in %s = %v, %v", name, ok, err)
		}
	}
}

// Online windows (V1.1-02, ADR 0048): set within the scope, listed with the node and the time of the
// change, with the audit entry in the same transaction; another group or organization finds nothing
// and changes nothing.
func TestFleetStore_SetOnlineWindows(t *testing.T) {
	f := setup(t)
	store := postgres.NewFleetStore(open(t, f.appDSN))
	ctx := context.Background()
	nodeA := uuid.New()
	createNode(t, f.db.OwnerDSN, orgA, nodeA)
	all, _ := tenant.ForAllGroups(tenant.OrgID(orgA))
	allB, _ := tenant.ForAllGroups(tenant.OrgID(orgB))
	otherGroup, _ := tenant.ForGroups(tenant.OrgID(orgA), tenant.GroupID(uuid.New()))
	windows := schedule.Windows{
		{Days: []time.Weekday{time.Monday, time.Friday}, Start: 90 * time.Minute, Duration: 4 * time.Hour, TimeZone: "Europe/Berlin"},
		{Days: []time.Weekday{time.Sunday}, Start: 22 * time.Hour, Duration: 3 * time.Hour, TimeZone: "UTC"},
	}
	at := time.Date(2026, 12, 16, 12, 0, 0, 0, time.UTC)
	audit := func(group tenant.GroupID, previous schedule.Windows) access.AuditEntry {
		return access.AuditEntry{
			Action: "node.online_windows_set", Target: "node:" + nodeA.String(),
			Details: map[string]string{"group": group.String(), "previous": previous.String()},
		}
	}
	for name, scope := range map[string]tenant.Scope{"another group": otherGroup, "another organization": allB} {
		if found, err := store.SetOnlineWindows(ctx, scope, identity.NodeID(nodeA), windows, at, audit); err != nil || found {
			t.Errorf("%s: found %v, %v", name, found, err)
		}
	}
	found, err := store.SetOnlineWindows(ctx, all, identity.NodeID(nodeA), windows, at, audit)
	if err != nil || !found {
		t.Fatalf("own node: found %v, %v", found, err)
	}
	listed := func() fleet.Node {
		t.Helper()
		nodes, err := store.List(ctx, all)
		if err != nil {
			t.Fatal(err)
		}
		for _, n := range nodes {
			if n.ID == identity.NodeID(nodeA) {
				return n
			}
		}
		t.Fatal("node missing")
		return fleet.Node{}
	}
	n := listed()
	if n.OnlineWindows.String() != windows.String() || n.OnlineWindowsSetAt == nil || !n.OnlineWindowsSetAt.Equal(at) {
		t.Errorf("windows %q set at %v", n.OnlineWindows, n.OnlineWindowsSetAt)
	}
	var audits int
	var previous string
	ownerQueryRow(t, f.db.OwnerDSN, `SELECT count(*), max(details->>'previous') FROM audit_log WHERE org_id = $1 AND action = 'node.online_windows_set'`,
		[]any{orgA}, &audits, &previous)
	if audits != 1 || previous != "" {
		t.Errorf("audit entries %d, previous %q", audits, previous)
	}
	// None again: the node always runs.
	if _, err := store.SetOnlineWindows(ctx, all, identity.NodeID(nodeA), schedule.Windows{}, at.Add(time.Hour), audit); err != nil {
		t.Fatal(err)
	}
	if n := listed(); len(n.OnlineWindows) != 0 {
		t.Errorf("cleared windows: %q", n.OnlineWindows)
	}
	// The database keeps the shape, whatever the server sends.
	ownerExecErr(t, f.db.OwnerDSN, `UPDATE nodes SET online_windows = '{}' WHERE id = $1`, nodeA)
}
