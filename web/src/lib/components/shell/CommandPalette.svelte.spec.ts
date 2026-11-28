import { create } from '@bufbuild/protobuf';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { api } from '#lib/api/client.js';
import { GetFleetSummaryResponseSchema } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { helpState } from '#lib/stores/help.svelte.js';
import { sessionState } from '#lib/stores/session.svelte.js';
import { fakeSession } from '#lib/test/fakes.js';
import CommandPalette from './CommandPalette.svelte';

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

const summary = create(GetFleetSummaryResponseSchema, {
	nodes: [
		{
			nodeId: '0193f5a0-0000-7000-8000-000000000001',
			hostname: 'web-01‮',
			groupName: 'web',
			osId: 'debian',
			osVersion: '13'
		},
		{
			nodeId: '0193f5a0-0000-7000-8000-000000000002',
			hostname: 'db-01',
			groupName: 'db',
			osId: 'alpine',
			osVersion: '3.22'
		}
	]
});

describe('CommandPalette', () => {
	beforeEach(() => {
		switchLocale('en');
		sessionState.status = 'authenticated';
		sessionState.current = fakeSession('Alpha');
	});
	afterEach(() => {
		vi.restoreAllMocks();
		goto.mockReset();
		sessionState.status = 'unknown';
		sessionState.current = undefined;
	});

	it('lists pages and actions, finds nodes by name or system and opens the chosen one', async () => {
		vi.spyOn(api.fleet, 'getFleetSummary').mockResolvedValue(summary);
		render(CommandPalette, { open: true });

		const input = page.getByRole('combobox', { name: 'Search' });
		await expect.element(input).toHaveFocus();
		await expect.element(page.getByRole('option', { name: /Fleet/ })).toBeVisible();
		// Without a query no nodes: a long fleet would push the pages away.
		expect(page.getByRole('option', { name: /db-01/ }).elements()).toHaveLength(0);

		await input.fill('alpine');
		await expect.element(page.getByRole('option', { name: /db-01/ })).toBeVisible();
		expect(page.getByRole('option').elements()).toHaveLength(1);

		await userEvent.keyboard('{Enter}');
		expect(goto).toHaveBeenCalledWith('/nodes/0193f5a0-0000-7000-8000-000000000002');
	});

	it('shows host names as text and moves with the arrow keys', async () => {
		vi.spyOn(api.fleet, 'getFleetSummary').mockResolvedValue(summary);
		render(CommandPalette, { open: true });

		const input = page.getByRole('combobox', { name: 'Search' });
		await input.fill('01');
		await expect.element(page.getByRole('option', { name: /web-01⟨U\+202E⟩/ })).toBeVisible();
		const first = page.getByRole('option').first();
		await expect.element(first).toHaveAttribute('aria-selected', 'true');
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
		await expect.element(first).toHaveAttribute('aria-selected', 'false');
	});

	it('runs actions and still works when the nodes fail', async () => {
		vi.spyOn(api.fleet, 'getFleetSummary').mockRejectedValue(new Error('down'));
		const help = vi.spyOn(helpState, 'open').mockImplementation(() => {});
		render(CommandPalette, { open: true, helpTopic: 'pages/fleet' });

		await expect
			.element(page.getByText('The nodes could not be loaded; pages and actions still work.'))
			.toBeVisible();
		await page.getByRole('combobox', { name: 'Search' }).fill('help');
		await page.getByRole('option', { name: /Help for this page/ }).click();
		expect(help).toHaveBeenCalledWith('pages/fleet');
	});
});
