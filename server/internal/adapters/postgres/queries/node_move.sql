-- Moving a node into another group (V1-26). All queries run inside InTenant.

-- Whether the node takes an active step of a rollout: updating, rebooting, health check or the
-- update of its agent (stopped rollouts still follow such steps).
-- name: NodeInRolloutStep :one
SELECT EXISTS (
    SELECT 1 FROM update_rollout_nodes WHERE node_id = sqlc.arg(node_id) AND state IN (2, 3, 4, 8)
)::boolean;

-- name: MoveNodeToGroup :execrows
UPDATE nodes SET group_id = sqlc.arg(group_id) WHERE id = sqlc.arg(id);

-- The node's waiting places in rollouts are skipped: no rollout of the old group starts it.
-- name: SkipWaitingRolloutPlaces :exec
UPDATE update_rollout_nodes SET state = 7, reason = sqlc.arg(reason), since = sqlc.arg(at)
WHERE node_id = sqlc.arg(node_id) AND state = 1;

-- Of the nodes those that belong to another group than the rollout's: moved since the
-- orchestrator loaded it.
-- name: NodesOutsideGroup :many
SELECT id FROM nodes WHERE id = ANY (sqlc.arg(node_ids)::uuid[]) AND group_id <> sqlc.arg(group_id);
