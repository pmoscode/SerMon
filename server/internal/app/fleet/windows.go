package fleet

import (
	"context"
	"fmt"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/schedule"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// WindowStore changes the online windows of nodes.
type WindowStore interface {
	// SetOnlineWindows replaces the online windows of the node if it lies within the scope's
	// groups, notes when (at), and writes the audit entry that audit builds from its group and its
	// previous windows, in one transaction. false: no such node within the scope.
	SetOnlineWindows(ctx context.Context, scope tenant.Scope, node identity.NodeID, windows schedule.Windows, at time.Time,
		audit func(group tenant.GroupID, previous schedule.Windows) access.AuditEntry) (bool, error)
}

// WindowSetter sets the online windows of nodes (V1.1-02, ADR 0048): a node with windows comes
// online in each of them and may be off otherwise, so they turn its offline alerts off. Only admins
// of the node's group set them, with a fresh step-up and an audit entry, as for tags.
type WindowSetter struct {
	store  WindowStore
	policy authz.Policy
	now    func() time.Time
}

// NewWindowSetter returns the use case.
func NewWindowSetter(store WindowStore, policy authz.Policy, now func() time.Time) *WindowSetter {
	return &WindowSetter{store: store, policy: policy, now: now}
}

// SetOnlineWindows replaces the node's online windows (empty: it always runs). Malformed windows
// are schedule.ErrInvalidWindow; a node outside the caller's admin groups is access.ErrNotFound,
// whether it exists or not.
func (s *WindowSetter) SetOnlineWindows(ctx context.Context, c access.Caller, node identity.NodeID, windows schedule.Windows) error {
	if err := windows.Validate(); err != nil {
		return err
	}
	scope, err := s.policy.ScopeForAction(c.Principal, authz.ScheduleNodes)
	if err != nil || (!scope.AllGroups() && len(scope.Groups()) == 0) {
		return access.ErrForbidden
	}
	at := s.now()
	if at.Sub(c.StepUpAt) > access.StepUpMaxAge {
		return access.ErrStepUpRequired
	}
	if windows == nil {
		windows = schedule.Windows{}
	}
	found, err := s.store.SetOnlineWindows(ctx, scope, node, windows, at, func(group tenant.GroupID, previous schedule.Windows) access.AuditEntry {
		return access.AuditEntry{
			Actor: c.Principal.User, Action: "node.online_windows_set", Target: "node:" + node.String(),
			Details: map[string]string{"group": group.String(), "windows": windows.String(), "previous": previous.String()},
		}
	})
	if err != nil {
		return fmt.Errorf("set online windows: %w", err)
	}
	if !found {
		return access.ErrNotFound
	}
	return nil
}
