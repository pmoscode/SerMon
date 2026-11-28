# Move to another group

A node belongs to exactly one group; it decides who sees the node and which configuration, modules and credentials its agent gets. Admins of the old and the new group move it after a fresh confirmation, and the move is in the audit log.

## What changes

- **Who sees it:** from now on only the members of the new group (and those with rights on all groups) – with all its history: metrics, events, alerts and logs go along. Members of the old group only no longer see it.
- **Its agent:** The configuration version rises, the agent gets the new group's log settings, modules and credentials at once. It replaces the old group's credentials as a whole and keeps none of them. Through another server instance this takes up to a minute.
- **Alerts:** The rules, notifications and maintenance windows of the new group apply. Open alerts stay with the node if their rule also applies to the new group; a rule of the old group only ends them in its next round.
- **Silences** are not changed: a silence of the old group – also one naming the node – no longer mutes it, one of the new group at once.
- **Updates:** A rollout of the old group leaves it out (its place shows as skipped in the history). The new group's update policy applies from its next window; a rollout running there already doesn't take it in.
- **Module suggestions:** The dismissed suggestions of the new group apply.

Tags, identity and certificates stay as they are.

## When it is not possible

While the node is in a step of a rollout (update, reboot, health check, update of the agent), wait until the step ends or cancel the rollout. A node being deleted can't be moved; cancel the deletion first ([Deactivate and delete](help:concepts/node-lifecycle)).
