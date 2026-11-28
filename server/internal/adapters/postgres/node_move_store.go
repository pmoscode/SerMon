package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/pmoscode/SerMon/server/internal/adapters/postgres/sqlcdb"
	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/nodemove"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// NodeMoveStore moves nodes between the groups of their organization (V1-26).
type NodeMoveStore struct{ db *DB }

var _ nodemove.Store = (*NodeMoveStore)(nil)

// NewNodeMoveStore returns the store.
func NewNodeMoveStore(db *DB) *NodeMoveStore { return &NodeMoveStore{db: db} }

// Move implements nodemove.Store. The updates of the organization are locked first, like a cancel
// by hand (M4-31): a save of the orchestrator in flight ends before, so a step it started is seen
// here, and the next save sees the move.
func (s *NodeMoveStore) Move(ctx context.Context, scope tenant.Scope, node identity.NodeID, to tenant.GroupID, decide func(nodemove.State) (*nodemove.Move, error)) error {
	return s.db.InTenant(ctx, scope, func(q *sqlcdb.Queries) error {
		if err := q.LockUpdates(ctx); err != nil {
			return fmt.Errorf("lock updates: %w", err)
		}
		row, err := q.NodeLifecycleState(ctx, sqlcdb.NodeLifecycleStateParams{
			ID: uuid.UUID(node), AllGroups: scope.AllGroups(), GroupIds: groupIDs(scope),
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return access.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("load node: %w", err)
		}
		exists, err := q.VisibleGroupExists(ctx, sqlcdb.VisibleGroupExistsParams{
			GroupID: uuid.UUID(to), AllGroups: scope.AllGroups(), GroupIds: groupIDs(scope),
		})
		if err != nil {
			return fmt.Errorf("target group: %w", err)
		}
		if !exists {
			return access.ErrNotFound
		}
		updating, err := q.NodeInRolloutStep(ctx, uuid.UUID(node))
		if err != nil {
			return fmt.Errorf("rollout steps: %w", err)
		}
		m, err := decide(nodemove.State{
			Group: tenant.GroupID(row.GroupID), Hostname: row.Hostname, DeletionDueAt: row.DeletionDueAt, Updating: updating,
		})
		if err != nil || m == nil {
			return err
		}
		return move(ctx, q, node, *m)
	})
}

func move(ctx context.Context, q *sqlcdb.Queries, node identity.NodeID, m nodemove.Move) error {
	n, err := q.MoveNodeToGroup(ctx, sqlcdb.MoveNodeToGroupParams{GroupID: uuid.UUID(m.To), ID: uuid.UUID(node)})
	if err != nil {
		return fmt.Errorf("move node: %w", err)
	}
	if n != 1 {
		return access.ErrNotFound
	}
	if err := q.SkipWaitingRolloutPlaces(ctx, sqlcdb.SkipWaitingRolloutPlacesParams{
		Reason: nodemove.SkippedReason, At: m.At, NodeID: uuid.UUID(node),
	}); err != nil {
		return fmt.Errorf("skip rollout places: %w", err)
	}
	// The node gets the configuration, modules and credentials of its new group (ADR 0030, 0039).
	if _, err := q.BumpAgentConfigVersion(ctx); err != nil {
		return fmt.Errorf("raise config version: %w", err)
	}
	return appendAudit(ctx, q, m.Audit)
}
