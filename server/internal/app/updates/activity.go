package updates

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/domain/command"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// Bounds of what the updates page of a node shows as under way (V1.1-05).
const (
	// MaxOpenRuns is how many open runs are shown, the newest.
	MaxOpenRuns = 10
	// RefreshWait is how long after sending a refresh its report is waited for.
	RefreshWait = 15 * time.Minute
	// ReturnWait is how long after sending a reboot the node's return is waited for.
	ReturnWait = time.Hour
	// activityRuns is how many of the latest runs are looked at.
	activityRuns = 50
)

// ActivityFacts is what the server knows of a node's commands: its latest runs (newest first, no
// refreshes), its latest refresh, when its last report was received and when its current or
// last session began. Times of the server only, never of the host (review M4-30).
type ActivityFacts struct {
	Runs        []command.Command
	Refresh     *command.Command
	ReceivedAt  time.Time
	ConnectedAt time.Time
}

// Activity is what is under way on a node.
type Activity struct {
	// Runs are the runs that haven't ended (pending, sent, running), newest first, with the state
	// as shown at now.
	Runs []command.Command
	// Refresh is the asked-for refresh while its report hasn't come.
	Refresh *command.Command
	// RebootWaiting is the newest reboot when it succeeded but the node hasn't connected since it
	// was sent.
	RebootWaiting *command.Command
}

// Open reports whether anything is under way.
func (a Activity) Open() bool {
	return len(a.Runs) > 0 || a.Refresh != nil || a.RebootWaiting != nil
}

// ActivityOf is what of facts is under way at now.
func ActivityOf(facts ActivityFacts, now time.Time) Activity {
	var a Activity
	rebootSeen := false
	for _, r := range facts.Runs {
		state := r.ShownState(now)
		if (state == command.Pending || state == command.Sent || state == command.Running) && len(a.Runs) < MaxOpenRuns {
			r.State = state
			a.Runs = append(a.Runs, r)
		}
		if r.Kind == command.Reboot && !rebootSeen {
			rebootSeen = true
			if rebootWaiting(r, state, facts.ConnectedAt, now) {
				a.RebootWaiting = &r
			}
		}
	}
	if r := facts.Refresh; r != nil && refreshOpen(*r, facts.ReceivedAt, now) {
		refresh := *r
		refresh.State = r.EffectiveState(now)
		a.Refresh = &refresh
	}
	return a
}

func rebootWaiting(r command.Command, state command.State, connected, now time.Time) bool {
	return state == command.Done && r.Result != nil && r.Result.Phase == command.Succeeded && r.SentAt != nil &&
		connected.Before(*r.SentAt) && now.Before(r.SentAt.Add(ReturnWait))
}

func refreshOpen(r command.Command, received, now time.Time) bool {
	switch r.EffectiveState(now) {
	case command.Pending, command.Sent:
		return true
	case command.Done:
		return r.SentAt != nil && received.Before(*r.SentAt) && now.Before(r.SentAt.Add(RefreshWait))
	case command.Running, command.Expired, command.Cancelled:
		return false
	}
	return false
}

// ActivityStore reads what the server knows of a node's commands.
type ActivityStore interface {
	// ActivityFacts returns the node's latest refresh and when its current or last session began;
	// Runs and ReceivedAt are left to the caller.
	ActivityFacts(ctx context.Context, org tenant.OrgID, node identity.NodeID) (ActivityFacts, error)
}

// WithActivity lets the service say what is under way on a node.
func (s *Service) WithActivity(store ActivityStore) *Service {
	s.activity = store
	return s
}

// Activity returns what is under way on n, a node the caller may view (from Node).
func (s *Service) Activity(ctx context.Context, c access.Caller, n NodeUpdates) (Activity, error) {
	if s.activity == nil {
		return Activity{}, errors.New("no activity store")
	}
	h, err := s.historyStore()
	if err != nil {
		return Activity{}, err
	}
	facts, err := s.activity.ActivityFacts(ctx, c.Principal.Org, n.Node)
	if err != nil {
		return Activity{}, fmt.Errorf("read activity: %w", err)
	}
	if facts.Runs, err = h.Runs(ctx, c.Principal.Org, n.Node, activityRuns); err != nil {
		return Activity{}, fmt.Errorf("list runs: %w", err)
	}
	facts.ReceivedAt = n.ReceivedAt
	return ActivityOf(facts, s.now()), nil
}
