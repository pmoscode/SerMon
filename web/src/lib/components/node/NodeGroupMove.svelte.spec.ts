import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError } from '@connectrpc/connect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { adminApi } from '#lib/api/admin.js';
import { api } from '#lib/api/client.js';
import {
	ListNodeGroupsResponseSchema,
	NodeGroupSchema
} from '#lib/api/gen/sermon/web/v1/access_pb.js';
import { MoveNodeResponseSchema, NodeSchema } from '#lib/api/gen/sermon/web/v1/node_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { sessionState } from '#lib/stores/session.svelte.js';
import { stepUpState } from '#lib/stores/stepup.svelte.js';
import { fakeSession, stepUpError } from '#lib/test/fakes.js';
import NodeGroupMove from './NodeGroupMove.svelte';

const web = '0193f5a0-0000-7000-8000-0000000000c1';
const db = '0193f5a0-0000-7000-8000-0000000000c2';
const lab = '0193f5a0-0000-7000-8000-0000000000c3';
const nodeId = '0193f5a0-0000-7000-8000-0000000000d1';

function node(due = false) {
	return create(NodeSchema, {
		id: nodeId,
		hostname: 'web-01',
		groupId: web,
		groupName: 'web',
		deletionDueAt: due ? timestampFromMs(Date.now() + 86_400_000) : undefined
	});
}

function rights(groups: string[]) {
	sessionState.current = { ...fakeSession(), moveGroupIds: groups };
	sessionState.status = 'authenticated';
}

function groups() {
	return vi.spyOn(adminApi.access, 'listNodeGroups').mockResolvedValue(
		create(ListNodeGroupsResponseSchema, {
			groups: [
				create(NodeGroupSchema, { id: web, name: 'web' }),
				create(NodeGroupSchema, { id: db, name: 'db' }),
				create(NodeGroupSchema, { id: lab, name: 'lab' })
			]
		})
	);
}

describe('NodeGroupMove', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => {
		vi.restoreAllMocks();
		if (stepUpState.open) stepUpState.finish(false);
		sessionState.current = undefined;
		sessionState.status = 'unknown';
	});

	it('shows the group to everyone, moving only to admins of the group', async () => {
		rights([db]);
		render(NodeGroupMove, { node: node(), onchange: () => {} });
		await expect.element(page.getByText('web')).toBeVisible();
		expect(
			page
				.getByRole('button')
				.elements()
				.map((b) => b.textContent?.trim())
		).not.toContain('Move to another group …');
	});

	it('offers no move for a node scheduled for deletion', async () => {
		rights(['*']);
		render(NodeGroupMove, { node: node(true), onchange: () => {} });
		await expect.element(page.getByText('web')).toBeVisible();
		expect(page.getByRole('button', { name: 'Move to another group …' }).elements()).toHaveLength(
			0
		);
	});

	it('offers the other groups the caller may move into and moves after the step-up', async () => {
		rights([web, db]);
		const list = groups();
		const move = vi
			.spyOn(api.node, 'moveNode')
			.mockRejectedValueOnce(stepUpError())
			.mockResolvedValueOnce(create(MoveNodeResponseSchema, {}));
		const changed = vi.fn();
		render(NodeGroupMove, { node: node(), onchange: changed });
		await page.getByRole('button', { name: 'Move to another group …' }).click();
		const select = page.getByRole('combobox', { name: 'New group' });
		await expect.element(select).toBeVisible();
		expect(list).toHaveBeenCalledOnce();
		// Neither its own group nor one without the right.
		const options = select.element().querySelectorAll('option');
		expect([...options].map((o) => o.textContent)).toEqual(['db']);
		expect(
			page.getByText(/only the members of the new group see the node/).elements()
		).toHaveLength(1);
		await page.getByRole('button', { name: 'Move node' }).click();
		await vi.waitFor(() => expect(stepUpState.open).toBe(true));
		stepUpState.finish(true);
		await vi.waitFor(() => expect(move).toHaveBeenCalledTimes(2));
		expect(move.mock.calls[1][0]).toEqual({ nodeId, groupId: db });
		await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
		await expect.element(page.getByText('Moved to db.')).toBeVisible();
	});

	it('says when there is no other group', async () => {
		rights([web]);
		groups();
		render(NodeGroupMove, { node: node(), onchange: () => {} });
		await page.getByRole('button', { name: 'Move to another group …' }).click();
		await expect
			.element(page.getByText('There is no other group you may move nodes into.'))
			.toBeVisible();
		expect(page.getByRole('button', { name: 'Move node' }).elements()).toHaveLength(0);
	});

	it('explains a refusal while the node is in a rollout', async () => {
		rights(['*']);
		groups();
		vi.spyOn(api.node, 'moveNode').mockRejectedValue(
			new ConnectError('the node is in an update of a rollout', Code.FailedPrecondition)
		);
		const changed = vi.fn();
		render(NodeGroupMove, { node: node(), onchange: changed });
		await page.getByRole('button', { name: 'Move to another group …' }).click();
		await page.getByRole('button', { name: 'Move node' }).click();
		await expect.element(page.getByRole('alert')).toMatchTextContent(/in a step of a rollout/);
		expect(changed).not.toHaveBeenCalled();
	});
});
