//go:build integration

package postgres_test

import (
	"context"
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/pmoscode/SerMon/server/internal/adapters/postgres"
	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/app/nodemove"
	"github.com/pmoscode/SerMon/server/internal/app/routing"
	"github.com/pmoscode/SerMon/server/internal/app/updates"
	"github.com/pmoscode/SerMon/server/internal/domain/command"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/role"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
	"github.com/pmoscode/SerMon/server/internal/domain/update"
)

// moveFixture is an organization with the groups old (both nodes) and target, and a policy of
// old that installs everything in a window open all day.
type moveFixture struct {
	updateFixture
	old, target tenant.GroupID
	db          *postgres.DB
	svc         *nodemove.Service
	agents      *moveAgents
}

type moveAgents struct{ changed []tenant.OrgID }

func (a *moveAgents) ConfigChanged(org tenant.OrgID) { a.changed = append(a.changed, org) }

func newMoveFixture(t *testing.T, maxParallel int) moveFixture {
	t.Helper()
	f := moveFixture{updateFixture: newUpdateFixture(t, 0), db: open(t, setup(t).appDSN), agents: &moveAgents{}}
	owner := setup(t).db.OwnerDSN
	f.old = nodeGroup(t, uuid.UUID(f.org), uuid.UUID(f.node))
	f.target = tenant.GroupID(uuid.New())
	ownerExec(t, owner, "INSERT INTO node_groups (id, org_id, name) VALUES ($1, $2, 'target')", uuid.UUID(f.target), uuid.UUID(f.org))
	ownerExec(t, owner, "UPDATE nodes SET group_id = $1, last_seen_at = now(), connected_at = now() - interval '1 hour' WHERE id IN ($2, $3)",
		uuid.UUID(f.old), uuid.UUID(f.node), uuid.UUID(f.peer))
	ownerExec(t, owner, "UPDATE nodes SET hostname = 'a-node' WHERE id = $1", uuid.UUID(f.node))
	ownerExec(t, owner, "UPDATE nodes SET hostname = 'b-node' WHERE id = $1", uuid.UUID(f.peer))
	ctx := context.Background()
	for _, n := range []identity.NodeID{f.node, f.peer} {
		r := update.Report{CollectedAt: time.Now(), Availability: update.Listed, Manager: update.Apt, Total: 2, Permissions: &update.Permissions{RemoteUpdates: true}}
		if _, err := postgres.NewUpdateStore(f.db, 0).Write(ctx, f.org, n, r, time.Now()); err != nil {
			t.Fatal(err)
		}
	}
	policy := updates.Policy{
		AgentUpdate: updates.AgentManual, Channel: update.ChannelStable, Group: f.old, Mode: updates.ModeAllAuto, UpdatedAt: time.Now(),
		Window:  &routing.Schedule{Days: []time.Weekday{0, 1, 2, 3, 4, 5, 6}, Start: 0, Duration: 24 * time.Hour, TimeZone: "UTC"},
		Rollout: updates.Rollout{MaxParallel: maxParallel, HealthCheck: 5 * time.Minute},
	}
	if err := postgres.NewUpdatePolicyStore(f.db).PutPolicy(ctx, scopeFor(t, uuid.UUID(f.org)), f.old, &policy, auditEntry("update_policy.update")); err != nil {
		t.Fatal(err)
	}
	f.svc = nodemove.NewService(postgres.NewNodeMoveStore(f.db), authz.NewPolicy(), time.Now, f.agents)
	// Orchestrators of other tests look after every organization: this one gives them nothing.
	t.Cleanup(func() { ownerExec(t, owner, "DELETE FROM update_policies WHERE org_id = $1", uuid.UUID(f.org)) })
	return f
}

func (f moveFixture) admin(bindings ...authz.Binding) access.Caller {
	if len(bindings) == 0 {
		bindings = []authz.Binding{{AllGroups: true, Role: role.Admin}}
	}
	return access.Caller{
		Principal: authz.Principal{User: identity.UserID(uuid.MustParse("0193f5a0-0000-7000-8000-0000000000a1")), Org: f.org, Bindings: bindings},
		StepUpAt:  time.Now(),
	}
}

func (f moveFixture) orchestrator(t *testing.T, holder string) *updates.Orchestrator {
	t.Helper()
	c := updates.DefaultOrchestratorConfig(holder+"-"+f.org.String()[:8], slog.New(slog.DiscardHandler))
	return updates.NewOrchestrator(postgres.NewRolloutStore(f.db), c)
}

func (f moveFixture) groupOf(t *testing.T, node identity.NodeID) tenant.GroupID {
	t.Helper()
	var g uuid.UUID
	queryOwner(t, setup(t).db.OwnerDSN, "SELECT group_id FROM nodes WHERE id = $1", []any{uuid.UUID(node)}, &g)
	return tenant.GroupID(g)
}

func (f moveFixture) version(t *testing.T) int64 {
	t.Helper()
	var v int64
	queryOwner(t, setup(t).db.OwnerDSN, "SELECT agent_config_version FROM organizations WHERE id = $1", []any{uuid.UUID(f.org)}, &v)
	return v
}

func (f moveFixture) commandsFor(t *testing.T, node identity.NodeID) int {
	t.Helper()
	var n int
	queryOwner(t, setup(t).db.OwnerDSN, "SELECT count(*) FROM node_commands WHERE org_id = $1 AND node_id = $2", []any{uuid.UUID(f.org), uuid.UUID(node)}, &n)
	return n
}

// V1-26: the node goes into the new group with the configuration version raised and an audit
// entry; its waiting place in the old group's rollout is skipped, and the rollout never starts it.
func TestNodeMove_MovesTheNodeAndTheOldGroupsRolloutLeavesIt(t *testing.T) {
	f := newMoveFixture(t, 1)
	ctx := context.Background()
	f.orchestrator(t, "a").Round(ctx) // a-node updates, b-node waits
	if f.commandsFor(t, f.node) != 1 || f.commandsFor(t, f.peer) != 0 {
		t.Fatalf("commands a=%d b=%d, want the first node only", f.commandsFor(t, f.node), f.commandsFor(t, f.peer))
	}
	before := f.version(t)
	if err := f.svc.Move(ctx, f.admin(), f.peer, f.target); err != nil {
		t.Fatal(err)
	}
	if g := f.groupOf(t, f.peer); g != f.target {
		t.Fatalf("group = %v, want the target", g)
	}
	if v := f.version(t); v != before+1 {
		t.Errorf("config version %d → %d, want raised by one", before, v)
	}
	if len(f.agents.changed) != 1 {
		t.Errorf("sessions told %v", f.agents.changed)
	}
	var state int
	var reason string
	queryOwner(t, setup(t).db.OwnerDSN, "SELECT state, reason FROM update_rollout_nodes WHERE org_id = $1 AND node_id = $2",
		[]any{uuid.UUID(f.org), uuid.UUID(f.peer)}, &state, &reason)
	if state != int(updates.NodeSkipped) || reason != nodemove.SkippedReason {
		t.Errorf("place of the moved node = %d %q, want skipped", state, reason)
	}
	var audit string
	queryOwner(t, setup(t).db.OwnerDSN, `SELECT details->>'from' || '>' || (details->>'to') || ' ' || (details->>'hostname') FROM audit_log
		WHERE org_id = $1 AND action = 'node.move' AND target = 'node:' || $2::text`, []any{uuid.UUID(f.org), uuid.UUID(f.peer).String()}, &audit)
	if audit != f.old.String()+">"+f.target.String()+" b-node" {
		t.Errorf("audit = %q", audit)
	}
	// The first node finishes; the rollout of the old group ends without the moved node.
	ended := time.Now()
	runs := postgres.NewCommandStore(f.db)
	var run uuid.UUID
	queryOwner(t, setup(t).db.OwnerDSN, "SELECT id FROM node_commands WHERE node_id = $1", []any{uuid.UUID(f.node)}, &run)
	if ok, err := runs.Record(ctx, f.org, f.node, run, command.Result{Phase: command.Succeeded, EndedAt: &ended}); err != nil || !ok {
		t.Fatalf("record = %v, %v", ok, err)
	}
	for range 3 {
		f.orchestrator(t, "a").Round(ctx)
	}
	if n := f.commandsFor(t, f.peer); n != 0 {
		t.Errorf("the old group's rollout sent %d commands to the moved node", n)
	}
}

// V1-26: a plan of the orchestrator made before the move is not saved, whether it starts the
// moved node (its command would reach a node of another group) or keeps it waiting (its place
// would be waiting again); the next round plans anew.
func TestNodeMove_TheOrchestratorDropsAPlanMadeBeforeTheMove(t *testing.T) {
	for name, parallel := range map[string]int{"the moved node starts": 2, "the moved node waits": 1} {
		t.Run(name, func(t *testing.T) {
			f := newMoveFixture(t, parallel)
			ctx := context.Background()
			store := postgres.NewRolloutStore(f.db)
			holder := "fence-" + f.org.String()[:8]
			if ok, err := store.Lease(ctx, f.org, holder, time.Minute); err != nil || !ok {
				t.Fatalf("lease = %v, %v", ok, err)
			}
			now := time.Now()
			state, err := store.Load(ctx, f.org, now)
			if err != nil || len(state.Groups) != 1 {
				t.Fatalf("Load() = %+v, %v", state, err)
			}
			g := state.Groups[0]
			r, actions := updates.Plan(now, g.Policy, g.Rollout, g.Nodes, state.Runs, 10, uuid.New)
			if r == nil || len(actions) == 0 {
				t.Fatalf("plan = %+v, %+v", r, actions)
			}
			if err := f.svc.Move(ctx, f.admin(), f.peer, f.target); err != nil {
				t.Fatal(err)
			}
			if err := store.Save(ctx, f.org, holder, now, []updates.Change{{Rollout: *r, Actions: actions}}); err != nil {
				t.Fatal(err)
			}
			var rollouts int
			queryOwner(t, setup(t).db.OwnerDSN, "SELECT count(*) FROM update_rollouts WHERE org_id = $1", []any{uuid.UUID(f.org)}, &rollouts)
			if f.commandsFor(t, f.peer) != 0 || f.commandsFor(t, f.node) != 0 || rollouts != 0 {
				t.Errorf("commands a=%d b=%d, %d rollouts; want the stale plan dropped", f.commandsFor(t, f.node), f.commandsFor(t, f.peer), rollouts)
			}
			// The next round plans anew: only the node that stayed.
			if err := store.Release(ctx, f.org, holder); err != nil {
				t.Fatal(err)
			}
			f.orchestrator(t, "b").Round(ctx)
			if f.commandsFor(t, f.peer) != 0 || f.commandsFor(t, f.node) != 1 {
				t.Errorf("commands a=%d b=%d after the next round", f.commandsFor(t, f.node), f.commandsFor(t, f.peer))
			}
		})
	}
}

// V1-26: the move waits for a save of the orchestrator in flight (it holds the updates' lock), so
// it sees a step that save started.
func TestNodeMove_WaitsForTheLockOfTheUpdates(t *testing.T) {
	f := newMoveFixture(t, 1)
	ctx := context.Background()
	if ok, err := postgres.NewRolloutStore(f.db).Lease(ctx, f.org, "lock-"+f.org.String()[:8], time.Minute); err != nil || !ok {
		t.Fatalf("lease = %v, %v", ok, err)
	}
	conn, err := pgx.Connect(ctx, setup(t).db.OwnerDSN)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, "SELECT 1 FROM update_leases WHERE org_id = $1 FOR UPDATE", uuid.UUID(f.org)); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- f.svc.Move(ctx, f.admin(), f.peer, f.target) }()
	deadline := time.Now().Add(10 * time.Second)
	for {
		var waiting int
		queryOwner(t, setup(t).db.OwnerDSN, "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%update_leases%'", nil, &waiting)
		if waiting > 0 {
			break
		}
		select {
		case err := <-done:
			t.Fatalf("the move didn't wait for the lock: %v", err)
		default:
		}
		if time.Now().After(deadline) {
			t.Fatal("the move never waited for the lock")
		}
		time.Sleep(20 * time.Millisecond)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if f.groupOf(t, f.peer) != f.target {
		t.Error("not moved after the lock")
	}
}

// V1-26: a node in a step of a rollout stays where it is (the old group's rollout would fail it).
func TestNodeMove_RefusesANodeInAnUpdate(t *testing.T) {
	f := newMoveFixture(t, 1)
	ctx := context.Background()
	f.orchestrator(t, "a").Round(ctx) // a-node updates
	before := f.version(t)
	if err := f.svc.Move(ctx, f.admin(), f.node, f.target); !errors.Is(err, nodemove.ErrUpdating) {
		t.Fatalf("move = %v, want ErrUpdating", err)
	}
	if f.groupOf(t, f.node) != f.old || f.version(t) != before {
		t.Error("moved or version raised anyway")
	}
}

// V1-26: the node and the target must lie within the caller's groups and its organization;
// without a tenant nothing happens.
func TestNodeMove_StaysWithinTheScopeAndTheOrganization(t *testing.T) {
	f := newMoveFixture(t, 1)
	ctx := context.Background()
	store := postgres.NewNodeMoveStore(f.db)
	foreign := tenant.GroupID(uuid.New())
	ownerExec(t, setup(t).db.OwnerDSN, "INSERT INTO node_groups (id, org_id, name) VALUES ($1, $2, $3)",
		uuid.UUID(foreign), orgB, "foreign-"+uuid.UUID(foreign).String()[:8])
	decide := func(nodemove.State) (*nodemove.Move, error) {
		return &nodemove.Move{To: f.target, At: time.Now(), Audit: auditEntry("node.move")}, nil
	}
	only := func(groups ...tenant.GroupID) tenant.Scope {
		s, err := tenant.ForGroups(f.org, groups...)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	before := f.version(t)
	for name, tc := range map[string]struct {
		scope tenant.Scope
		to    tenant.GroupID
	}{
		"target outside the scope":      {only(f.old), f.target},
		"node outside the scope":        {only(f.target), f.target},
		"group of another organization": {scopeFor(t, uuid.UUID(f.org)), foreign},
		"unknown group":                 {scopeFor(t, uuid.UUID(f.org)), tenant.GroupID(uuid.New())},
	} {
		if err := store.Move(ctx, tc.scope, f.node, tc.to, decide); !errors.Is(err, access.ErrNotFound) {
			t.Errorf("%s: %v, want NotFound", name, err)
		}
	}
	// Another organization doesn't find the node.
	if err := store.Move(ctx, scopeFor(t, orgB), f.node, foreign, decide); !errors.Is(err, access.ErrNotFound) {
		t.Errorf("other organization: %v", err)
	}
	if err := store.Move(ctx, tenant.Scope{}, f.node, f.target, decide); err == nil {
		t.Error("a move without a tenant went through")
	}
	if f.groupOf(t, f.node) != f.old || f.version(t) != before {
		t.Error("something moved")
	}
	// A refusal of decide leaves everything as it was.
	refused := errors.New("refused")
	if err := store.Move(ctx, scopeFor(t, uuid.UUID(f.org)), f.node, f.target, func(nodemove.State) (*nodemove.Move, error) { return nil, refused }); !errors.Is(err, refused) {
		t.Errorf("refusal = %v", err)
	}
	if f.groupOf(t, f.node) != f.old || f.version(t) != before {
		t.Error("moved despite the refusal")
	}
	// Admins of both groups move it.
	if err := f.svc.Move(ctx, f.admin(authz.Binding{Group: f.old, Role: role.Admin}, authz.Binding{Group: f.target, Role: role.Admin}), f.node, f.target); err != nil {
		t.Fatal(err)
	}
	if f.groupOf(t, f.node) != f.target {
		t.Error("not moved")
	}
}
