import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { beforeEach, describe, expect, it } from 'vitest';
import {
	GetNodeUpdatesResponseSchema,
	UpdateRunKind,
	UpdateRunState
} from '#lib/api/gen/sermon/web/v1/update_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { activityLines, activityOpen, blocksActions } from './activity.js';

const now = new Date(Date.UTC(2026, 11, 14, 12, 0, 0));
const minutesAgo = (n: number) => timestampFromMs(now.getTime() - n * 60_000);

describe('activity of a node (V1.1-05)', () => {
	beforeEach(() => switchLocale('en'));

	it('is nothing without open runs, refresh or reboot', () => {
		const res = create(GetNodeUpdatesResponseSchema, {});
		expect(activityOpen(res)).toBe(false);
		expect(activityOpen(undefined)).toBe(false);
		expect(blocksActions(res)).toBe(false);
		expect(activityLines(res, now, 'en')).toEqual([]);
	});

	it('says where each run and the refresh are', () => {
		const res = create(GetNodeUpdatesResponseSchema, {
			refresh: { state: UpdateRunState.SENT, createTime: minutesAgo(1) },
			openRuns: [
				{
					runId: 'a',
					kind: UpdateRunKind.UPDATE,
					state: UpdateRunState.PENDING,
					createTime: minutesAgo(1)
				},
				{
					runId: 'b',
					kind: UpdateRunKind.SELF_UPDATE,
					state: UpdateRunState.SENT,
					createTime: minutesAgo(2)
				},
				{
					runId: 'c',
					kind: UpdateRunKind.REBOOT,
					state: UpdateRunState.RUNNING,
					createTime: minutesAgo(5),
					startTime: minutesAgo(3)
				}
			]
		});
		expect(activityOpen(res)).toBe(true);
		expect(blocksActions(res)).toBe(true);
		expect(activityLines(res, now, 'en')).toEqual([
			'List again: the agent lists the updates, the report follows.',
			'Updates: waiting for the agent',
			'Agent update: sent to the agent',
			'Reboot: running, started 3 minutes ago'
		]);
	});

	it('waits for the agent to take a refresh, which blocks no other action', () => {
		const res = create(GetNodeUpdatesResponseSchema, {
			refresh: { state: UpdateRunState.PENDING, createTime: minutesAgo(1) }
		});
		expect(activityOpen(res)).toBe(true);
		expect(blocksActions(res)).toBe(false);
		expect(activityLines(res, now, 'en')).toEqual(['List again: waiting for the agent']);
	});

	it('waits for the host to come back after a reboot', () => {
		const res = create(GetNodeUpdatesResponseSchema, {
			rebootWaiting: {
				runId: 'r',
				kind: UpdateRunKind.REBOOT,
				state: UpdateRunState.SUCCEEDED,
				createTime: minutesAgo(9),
				endTime: minutesAgo(4)
			}
		});
		expect(activityOpen(res)).toBe(true);
		expect(blocksActions(res)).toBe(true);
		expect(activityLines(res, now, 'en')).toEqual([
			'Reboot: waiting for the host to come back (rebooted 4 minutes ago)'
		]);
	});

	it('speaks German too', () => {
		switchLocale('de');
		const res = create(GetNodeUpdatesResponseSchema, {
			openRuns: [{ runId: 'a', kind: UpdateRunKind.UPDATE, state: UpdateRunState.SENT }]
		});
		expect(activityLines(res, now, 'de')).toEqual(['Updates: an den Agent gesendet']);
	});
});
