package updates_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/app/updates"
	"github.com/pmoscode/SerMon/server/internal/domain/command"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/role"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// run is a command of the node made at t0 + made, in state, sent at sent (nil: not sent) and
// with phase as its result (PhaseUnknown: no result).
func run(kind command.Kind, made time.Duration, state command.State, sent *time.Duration, phase command.Phase) command.Command {
	c := command.Command{
		ID: uuid.Must(uuid.NewV7()), Node: node, Kind: kind, State: state,
		CreatedAt: t0.Add(made), ExpiresAt: t0.Add(made + command.DefaultExpiry),
	}
	if kind == command.Update {
		c.Scope = command.ScopeSecurity
	}
	if sent != nil {
		at := t0.Add(*sent)
		c.SentAt = &at
	}
	if phase != command.PhaseUnknown {
		c.Result = &command.Result{Phase: phase}
	}
	return c
}

func after(d time.Duration) *time.Duration { return &d }

func ids(runs []command.Command) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(runs))
	for _, r := range runs {
		out = append(out, r.ID)
	}
	return out
}

func TestActivity_OpenRunsAreThoseNotEnded(t *testing.T) {
	now := t0.Add(5 * time.Minute)
	pending := run(command.Update, 4*time.Minute, command.Pending, nil, command.PhaseUnknown)
	sent := run(command.SelfUpdate, 3*time.Minute, command.Sent, after(3*time.Minute), command.PhaseUnknown)
	running := run(command.Reboot, 2*time.Minute, command.Running, after(2*time.Minute), command.Started)
	done := run(command.Update, time.Minute, command.Done, after(time.Minute), command.Succeeded)
	expired := run(command.Update, -time.Hour, command.Pending, nil, command.PhaseUnknown)
	cancelled := run(command.Update, 30*time.Second, command.Pending, nil, command.PhaseUnknown)
	cancelledAt := t0.Add(time.Minute)
	cancelled.CancelledAt = &cancelledAt

	a := updates.ActivityOf(updates.ActivityFacts{
		Runs: []command.Command{pending, sent, running, done, cancelled, expired}, ConnectedAt: now,
	}, now)

	if got, want := ids(a.Runs), ids([]command.Command{pending, sent, running}); len(got) != len(want) || got[0] != want[0] || got[1] != want[1] || got[2] != want[2] {
		t.Fatalf("Runs = %v, want %v (newest first, without done, cancelled and expired)", got, want)
	}
	if a.Runs[0].State != command.Pending || a.Runs[2].State != command.Running {
		t.Errorf("states = %v, %v", a.Runs[0].State, a.Runs[2].State)
	}
	if a.Refresh != nil || a.RebootWaiting != nil || !a.Open() {
		t.Errorf("Refresh = %v, RebootWaiting = %v, Open = %v", a.Refresh, a.RebootWaiting, a.Open())
	}
	if updates.ActivityOf(updates.ActivityFacts{Runs: []command.Command{done, expired}}, now).Open() {
		t.Error("only ended runs: nothing open")
	}
}

func TestActivity_OpenRunsAreBounded(t *testing.T) {
	var runs []command.Command
	for i := range updates.MaxOpenRuns + 5 {
		runs = append(runs, run(command.Update, time.Duration(-i)*time.Second, command.Pending, nil, command.PhaseUnknown))
	}
	a := updates.ActivityOf(updates.ActivityFacts{Runs: runs}, t0)
	if len(a.Runs) != updates.MaxOpenRuns || a.Runs[0].ID != runs[0].ID {
		t.Fatalf("Runs = %d, want the newest %d", len(a.Runs), updates.MaxOpenRuns)
	}
}

func TestActivity_RefreshUntilAReportCame(t *testing.T) {
	waiting := run(command.Refresh, 0, command.Pending, nil, command.PhaseUnknown)
	// A refresh is done once sent: the agent lists, its report follows.
	listing := run(command.Refresh, 0, command.Done, after(10*time.Second), command.PhaseUnknown)
	for name, tc := range map[string]struct {
		refresh  command.Command
		received time.Time
		now      time.Time
		open     bool
	}{
		"waits for the agent":           {waiting, t0.Add(-time.Hour), t0.Add(time.Minute), true},
		"expired, the agent never came": {waiting, t0.Add(-time.Hour), t0.Add(command.DefaultExpiry), false},
		"sent, no report yet":           {listing, t0.Add(-time.Hour), t0.Add(2 * time.Minute), true},
		"sent, report before the send":  {listing, t0.Add(9 * time.Second), t0.Add(2 * time.Minute), true},
		"sent, the report came":         {listing, t0.Add(11 * time.Second), t0.Add(2 * time.Minute), false},
		"sent, report at the send":      {listing, t0.Add(10 * time.Second), t0.Add(2 * time.Minute), false},
		"sent long ago, given up":       {listing, t0.Add(-time.Hour), t0.Add(10*time.Second + updates.RefreshWait), false},
	} {
		t.Run(name, func(t *testing.T) {
			a := updates.ActivityOf(updates.ActivityFacts{Refresh: &tc.refresh, ReceivedAt: tc.received}, tc.now)
			if (a.Refresh != nil) != tc.open || a.Open() != tc.open {
				t.Fatalf("Refresh = %v, Open = %v, want %v", a.Refresh, a.Open(), tc.open)
			}
		})
	}
	if updates.ActivityOf(updates.ActivityFacts{}, t0).Open() {
		t.Error("no refresh, no runs: nothing open")
	}
}

func TestActivity_RebootWaitsForANewSession(t *testing.T) {
	rebooted := run(command.Reboot, 0, command.Done, after(10*time.Second), command.Succeeded)
	failed := run(command.Reboot, 0, command.Done, after(10*time.Second), command.Failed)
	update := run(command.Update, time.Minute, command.Done, after(time.Minute), command.Succeeded)
	for name, tc := range map[string]struct {
		runs      []command.Command
		connected time.Time
		now       time.Time
		waiting   bool
	}{
		"not back yet":               {[]command.Command{rebooted}, t0, t0.Add(3 * time.Minute), true},
		"back: a session since send": {[]command.Command{rebooted}, t0.Add(2 * time.Minute), t0.Add(3 * time.Minute), false},
		"session at the send":        {[]command.Command{rebooted}, t0.Add(10 * time.Second), t0.Add(time.Minute), false},
		"a failed reboot":            {[]command.Command{failed}, t0, t0.Add(3 * time.Minute), false},
		"given up after a while":     {[]command.Command{rebooted}, t0, t0.Add(10*time.Second + updates.ReturnWait), false},
		"only the newest reboot":     {[]command.Command{failed, rebooted}, t0, t0.Add(3 * time.Minute), false},
		"behind a later update":      {[]command.Command{update, rebooted}, t0, t0.Add(3 * time.Minute), true},
	} {
		t.Run(name, func(t *testing.T) {
			a := updates.ActivityOf(updates.ActivityFacts{Runs: tc.runs, ConnectedAt: tc.connected}, tc.now)
			if (a.RebootWaiting != nil) != tc.waiting || a.Open() != tc.waiting {
				t.Fatalf("RebootWaiting = %v, Open = %v, want %v", a.RebootWaiting, a.Open(), tc.waiting)
			}
			if tc.waiting && a.RebootWaiting.ID != rebooted.ID {
				t.Errorf("RebootWaiting = %v, want %v", a.RebootWaiting.ID, rebooted.ID)
			}
		})
	}
}

// activityStore has the facts of node in org; it records what it was asked.
type activityStore struct {
	facts updates.ActivityFacts
	org   tenant.OrgID
	node  identity.NodeID
	fail  bool
}

func (s *activityStore) ActivityFacts(_ context.Context, o tenant.OrgID, n identity.NodeID) (updates.ActivityFacts, error) {
	s.org, s.node = o, n
	if s.fail {
		return updates.ActivityFacts{}, errors.New("database down")
	}
	return s.facts, nil
}

func TestService_ActivityOfAVisibleNode(t *testing.T) {
	open := command.Command{ID: uuid.New(), Node: node, Kind: command.Update, Scope: command.ScopeAll, State: command.Pending, CreatedAt: t0, ExpiresAt: t0.Add(command.DefaultExpiry)}
	sent := t0.Add(-time.Minute)
	refresh := command.Command{ID: uuid.New(), Node: node, Kind: command.Refresh, State: command.Done, CreatedAt: sent, ExpiresAt: sent.Add(command.DefaultExpiry), SentAt: &sent}
	facts := &activityStore{facts: updates.ActivityFacts{Refresh: &refresh, ConnectedAt: t0.Add(-time.Hour)}}
	svc := updates.NewService(&store{}, authz.NewPolicy()).
		WithRefresher(&refresher{}, func() time.Time { return t0.Add(time.Minute) }).
		WithHistory(&history{run: open}).WithActivity(facts)
	ctx := context.Background()
	c := caller(role.Viewer, false)
	n, err := svc.Node(ctx, c, node)
	if err != nil {
		t.Fatal(err)
	}
	// The report was received before the refresh went out: it is still under way.
	n.ReceivedAt = sent.Add(-time.Second)
	a, err := svc.Activity(ctx, c, n)
	if err != nil || len(a.Runs) != 1 || a.Runs[0].ID != open.ID || a.Refresh == nil || a.Refresh.ID != refresh.ID {
		t.Fatalf("Activity() = %+v, %v", a, err)
	}
	if facts.org != org || facts.node != node {
		t.Errorf("asked for %v/%v", facts.org, facts.node)
	}
	n.ReceivedAt = sent
	if a, _ := svc.Activity(ctx, c, n); a.Refresh != nil {
		t.Errorf("the report came with the send: %+v", a.Refresh)
	}
	facts.fail = true
	if _, err := svc.Activity(ctx, c, n); err == nil {
		t.Error("a failing store is an error")
	}
	if _, err := updates.NewService(&store{}, authz.NewPolicy()).Activity(ctx, c, n); err == nil {
		t.Error("without a store: an error")
	}
}
