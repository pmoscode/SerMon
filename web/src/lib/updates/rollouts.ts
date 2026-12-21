import { RolloutState, type Rollout } from '#lib/api/gen/sermon/web/v1/update_pb.js';
import { REFRESH_FAST, REFRESH_SLOW } from '#lib/stores/refresh.svelte.js';

/** The updates page follows a running rollout closely (V1.1-10), otherwise it refreshes slowly. */
export function rolloutsRefresh(rollouts: Rollout[]): number {
	return rollouts.some((r) => r.state === RolloutState.RUNNING) ? REFRESH_FAST : REFRESH_SLOW;
}
