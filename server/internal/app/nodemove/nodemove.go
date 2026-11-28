// Package nodemove moves a node into another group of its organization (V1-26, ADR 0039
// addendum V1-26): its admins on both groups decide, with a step-up and an audit entry. The node
// takes its history along; from then on the new group's members see it, its agent gets the new
// group's configuration, modules and credentials, and rollouts of the old group leave it alone.
package nodemove

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

var (
	// ErrUpdating means the node takes a step of a rollout (update, reboot, health check or the
	// update of its agent): moved now, the rollout of the old group would fail it.
	ErrUpdating = errors.New("the node is in an update of a rollout: wait until its step ends or cancel the rollout")
	// ErrScheduledForDeletion means the node is to be deleted.
	ErrScheduledForDeletion = errors.New("the node is scheduled for deletion: cancel the deletion before moving it")
)

// SkippedReason is what a rollout of the old group notes for the node's place it skipped.
const SkippedReason = "moved to another group"

// State is what the store knows of the node when it decides.
type State struct {
	Group         tenant.GroupID
	Hostname      string
	DeletionDueAt *time.Time
	// Updating: the node takes an active step of a rollout.
	Updating bool
}

// Move is the decided move with its audit entry.
type Move struct {
	To    tenant.GroupID
	At    time.Time
	Audit access.AuditEntry
}

// Store persists the move.
type Store interface {
	// Move locks the updates of the organization and the node if both it and the target group lie
	// within the scope's groups (access.ErrNotFound otherwise), lets decide choose from the
	// node's state and, unless it returns no move, in the same transaction moves the node, skips
	// its waiting places in rollouts, raises the configuration version of the organization and
	// writes the audit entry. An error of decide is returned as is.
	Move(ctx context.Context, scope tenant.Scope, node identity.NodeID, to tenant.GroupID, decide func(State) (*Move, error)) error
}

// Agents tells the agent sessions of the organization on this server that their configuration
// changed; other instances notice at their next check (ADR 0030).
type Agents interface {
	ConfigChanged(org tenant.OrgID)
}

// Service is the use case.
type Service struct {
	store  Store
	policy authz.Policy
	now    func() time.Time
	agents Agents
}

// NewService returns the use case.
func NewService(store Store, policy authz.Policy, now func() time.Time, agents Agents) *Service {
	return &Service{store: store, policy: policy, now: now, agents: agents}
}

// Move moves the node into the group to. The caller needs move_nodes on the node's group and on
// to, and a fresh step-up. A node in its group already is left as it is.
func (s *Service) Move(ctx context.Context, c access.Caller, node identity.NodeID, to tenant.GroupID) error {
	scope, err := s.policy.ScopeForAction(c.Principal, authz.MoveNodes)
	if err != nil || (!scope.AllGroups() && len(scope.Groups()) == 0) ||
		!s.policy.Allowed(c.Principal, authz.MoveNodes, authz.InGroup(c.Principal.Org, to)) {
		return access.ErrForbidden
	}
	if s.now().Sub(c.StepUpAt) > access.StepUpMaxAge {
		return access.ErrStepUpRequired
	}
	moved := false
	err = s.store.Move(ctx, scope, node, to, func(st State) (*Move, error) {
		switch {
		case st.Group == to:
			return nil, nil
		case st.DeletionDueAt != nil:
			return nil, ErrScheduledForDeletion
		case st.Updating:
			return nil, ErrUpdating
		}
		moved = true
		return &Move{To: to, At: s.now(), Audit: access.AuditEntry{
			Actor: c.Principal.User, Action: "node.move", Target: "node:" + node.String(),
			Details: map[string]string{"from": st.Group.String(), "to": to.String(), "hostname": st.Hostname},
		}}, nil
	})
	if err != nil {
		return fmt.Errorf("move node: %w", err)
	}
	if moved && s.agents != nil {
		s.agents.ConfigChanged(c.Principal.Org)
	}
	return nil
}
