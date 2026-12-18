import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { api } from '#lib/api/client.js';
import { OnlineWindowSchema } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import {
	NodeSchema,
	SetNodeOnlineWindowsResponseSchema
} from '#lib/api/gen/sermon/web/v1/node_pb.js';
import { Weekday } from '#lib/api/gen/sermon/web/v1/silence_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { sessionState } from '#lib/stores/session.svelte.js';
import { stepUpState } from '#lib/stores/stepup.svelte.js';
import { fakeSession, stepUpError } from '#lib/test/fakes.js';
import NodeOnlineWindows from './NodeOnlineWindows.svelte';

const group = '0193f5a0-0000-7000-8000-0000000000c1';
const nodeId = '0193f5a0-0000-7000-8000-0000000000d1';
const nightly = create(OnlineWindowSchema, {
	days: [Weekday.MONDAY, Weekday.TUESDAY],
	startMinute: 90,
	durationMinutes: 240,
	timeZone: 'Europe/Berlin'
});
const node = create(NodeSchema, {
	id: nodeId,
	hostname: 'backup-01',
	groupId: group,
	onlineWindows: [nightly],
	nextWindowTime: timestampFromDate(new Date('2026-12-21T00:30:00Z'))
});

function rights(groups: string[]) {
	sessionState.current = { ...fakeSession(), scheduleGroupIds: groups };
	sessionState.status = 'authenticated';
}

// V1.1-02: the online windows of a node (ADR 0048).
describe('NodeOnlineWindows', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => {
		vi.restoreAllMocks();
		if (stepUpState.open) stepUpState.finish(false);
		sessionState.current = undefined;
		sessionState.status = 'unknown';
	});

	it('shows the windows and the next one to everyone, editing only to admins of the group', async () => {
		rights(['0193f5a0-0000-7000-8000-0000000000ff']);
		render(NodeOnlineWindows, { node, onchange: () => {} });
		const list = page.getByRole('list', { name: 'Online windows' });
		await expect
			.element(list)
			.toMatchTextContent(/Monday, Tuesday from 01:30 for 4 h \(Europe\/Berlin\)/);
		await expect.element(page.getByText(/Next window:/)).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('says that a node without windows always runs', async () => {
		rights([]);
		render(NodeOnlineWindows, {
			node: create(NodeSchema, { id: nodeId, groupId: group }),
			onchange: () => {}
		});
		await expect.element(page.getByText('Always runs')).toBeVisible();
	});

	it('adds a window and saves after the step-up', async () => {
		rights(['*']);
		const set = vi
			.spyOn(api.node, 'setNodeOnlineWindows')
			.mockRejectedValueOnce(stepUpError())
			.mockResolvedValueOnce(create(SetNodeOnlineWindowsResponseSchema, {}));
		const changed = vi.fn();
		render(NodeOnlineWindows, { node, onchange: changed });
		await page.getByRole('button', { name: 'Edit online windows' }).click();
		await page.getByRole('button', { name: 'Add window' }).click();
		const second = page.getByRole('group', { name: 'Window 2' });
		await second.getByLabelText('Start').fill('22:00');
		await second.getByLabelText('Saturday').click();
		await page.getByRole('button', { name: 'Save' }).click();
		await vi.waitFor(() => expect(stepUpState.open).toBe(true));
		stepUpState.finish(true);
		await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(2));
		const sent = set.mock.calls[1][0] as {
			nodeId: string;
			windows: { days: Weekday[]; startMinute: number }[];
		};
		expect(sent.nodeId).toBe(nodeId);
		expect(sent.windows).toHaveLength(2);
		expect(sent.windows[0]).toMatchObject({
			days: [Weekday.MONDAY, Weekday.TUESDAY],
			startMinute: 90
		});
		expect(sent.windows[1].startMinute).toBe(22 * 60);
		expect(sent.windows[1].days).not.toContain(Weekday.SATURDAY);
		await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
	});

	it('removes all windows: the node always runs again', async () => {
		rights([group]);
		const set = vi
			.spyOn(api.node, 'setNodeOnlineWindows')
			.mockResolvedValue(create(SetNodeOnlineWindowsResponseSchema, {}));
		render(NodeOnlineWindows, { node, onchange: () => {} });
		await page.getByRole('button', { name: 'Edit online windows' }).click();
		await page.getByRole('button', { name: 'Remove window' }).click();
		await page.getByRole('button', { name: 'Save' }).click();
		await vi.waitFor(() => expect(set).toHaveBeenCalledOnce());
		expect((set.mock.calls[0][0] as { windows: unknown[] }).windows).toEqual([]);
	});
});
