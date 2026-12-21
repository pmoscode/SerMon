import { create } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { RolloutSchema, RolloutState } from '#lib/api/gen/sermon/web/v1/update_pb.js';
import { REFRESH_FAST, REFRESH_SLOW } from '#lib/stores/refresh.svelte.js';
import { rolloutsRefresh } from './rollouts.js';

const rollout = (state: RolloutState) => create(RolloutSchema, { state });

describe('rolloutsRefresh', () => {
	it('refreshes fast while a rollout runs', () => {
		expect(rolloutsRefresh([rollout(RolloutState.DONE), rollout(RolloutState.RUNNING)])).toBe(
			REFRESH_FAST
		);
	});

	it('refreshes slowly otherwise', () => {
		expect(rolloutsRefresh([rollout(RolloutState.DONE), rollout(RolloutState.STOPPED)])).toBe(
			REFRESH_SLOW
		);
		expect(rolloutsRefresh([])).toBe(REFRESH_SLOW);
	});
});
