import { createRawSnippet } from 'svelte';
import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { ConnectError } from '@connectrpc/connect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { api, Code } from '#lib/api/client.js';
import { modulesApi } from '#lib/api/modules.js';
import { ListMetricsResponseSchema } from '#lib/api/gen/sermon/web/v1/metrics_pb.js';
import {
	GetModuleSettingsResponseSchema,
	GetNodeModulesResponseSchema,
	ListModuleHintsResponseSchema,
	ListModulesResponseSchema,
	ModuleState
} from '#lib/api/gen/sermon/web/v1/module_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { sessionState } from '#lib/stores/session.svelte.js';
import { stepUpState } from '#lib/stores/stepup.svelte.js';
import { fakeSession, stepUpError } from '#lib/test/fakes.js';
import FleetModuleHints from './FleetModuleHints.svelte';
import ModuleSettingsPanel from './ModuleSettingsPanel.svelte';
import NodeModules from './NodeModules.svelte';

const web = '0193f5a0-0000-7000-8000-0000000000aa';
const db = '0193f5a0-0000-7000-8000-0000000000ab';
const node = '0193f5a0-0000-7000-8000-000000000001';
const hostile = '<img src=x onerror=alert(1)> refused \u202Eby host';
const simulateSchema = JSON.stringify({
	type: 'object',
	additionalProperties: false,
	properties: {
		behavior: { type: 'string', enum: ['ok', 'fail'], maxLength: 8, default: 'ok' },
		value: { type: 'integer', minimum: 0, maximum: 1000, default: 1 },
		token: { type: 'string', writeOnly: true, maxLength: 64 }
	}
});

function catalog() {
	vi.spyOn(modulesApi.modules, 'listModules').mockResolvedValue(
		create(ListModulesResponseSchema, {
			modules: [
				{ id: 'simulate', schemaJson: simulateSchema, secretFields: ['token'] },
				{
					id: 'smart',
					schemaJson: '{"type":"object","additionalProperties":false,"properties":{}}'
				}
			]
		})
	);
}

function settings() {
	return create(GetModuleSettingsResponseSchema, {
		version: 4n,
		groups: [
			{
				groupId: web,
				groupName: 'web',
				available: ['simulate', 'unknown_one'],
				modules: [
					{
						moduleId: 'simulate',
						enabled: true,
						interval: { seconds: 20n },
						configJson: '{"value":3}',
						secretsSet: ['token']
					}
				]
			},
			{ groupId: db, groupName: 'db', available: [] }
		]
	});
}

function asAdmin(admin: boolean) {
	sessionState.current = { ...fakeSession('Org'), orgAdmin: admin };
}

describe('ModuleSettingsPanel', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => {
		vi.restoreAllMocks();
		if (stepUpState.open) stepUpState.finish(false);
	});

	it('shows what the group runs, the other modules of its agents on demand (V1.1-17)', async () => {
		catalog();
		const data = settings();
		data.groups[0].available.push('smart');
		vi.spyOn(modulesApi.modules, 'getModuleSettings').mockResolvedValue(data);
		render(ModuleSettingsPanel, { group: web });
		await expect.element(page.getByText('Test module (simulate)')).toBeVisible();
		// The help text of the module (V1-10).
		await expect.element(page.getByRole('button', { name: 'Help: Simulation' })).toBeVisible();
		await expect.element(page.getByText('On · every 20 s')).toBeVisible();
		const more = page.getByRole('button', { name: 'More modules (1)' });
		await expect.element(more).toHaveAttribute('aria-expanded', 'false');
		expect(page.getByText('SMART').elements()).toHaveLength(0);
		await more.click();
		await expect.element(page.getByRole('button', { name: 'Set up: SMART' })).toBeVisible();
		// A module the server doesn't know is not offered, nor are the other groups' modules.
		expect(document.body.textContent).not.toContain('unknown_one');
	});

	it('says when the agents of the group reported nothing', async () => {
		catalog();
		vi.spyOn(modulesApi.modules, 'getModuleSettings').mockResolvedValue(settings());
		render(ModuleSettingsPanel, { group: db });
		await expect
			.element(page.getByText("The nodes of this group haven't reported any modules yet."))
			.toBeVisible();
		expect(document.body.textContent).not.toContain('Test module (simulate)');
	});

	it('saves a module after the step-up and shows what the server refuses', async () => {
		catalog();
		vi.spyOn(modulesApi.modules, 'getModuleSettings').mockResolvedValue(settings());
		const set = vi
			.spyOn(modulesApi.modules, 'setGroupModule')
			.mockRejectedValueOnce(stepUpError())
			.mockRejectedValueOnce(
				new ConnectError('simulate: value: 1001 is not within 0 to 1000', Code.InvalidArgument)
			)
			.mockResolvedValueOnce({} as never);
		render(ModuleSettingsPanel, { group: web });
		await page.getByRole('button', { name: 'Set up: Test module (simulate)' }).click();
		await expect.element(page.getByLabelText('Value')).toHaveValue('3');
		// The stored credential is named, its value never shown.
		expect(page.getByTestId('secret-state').element().textContent?.trim()).toBe('Set');
		await expect.element(page.getByLabelText(/^Token/)).toHaveValue('');
		await page.getByLabelText('Value').fill('7');
		await page.getByRole('button', { name: 'Save' }).click();
		await vi.waitFor(() => expect(stepUpState.open).toBe(true));
		stepUpState.finish(true);
		await expect
			.element(page.getByText('Refused: simulate: value: 1001 is not within 0 to 1000'))
			.toBeVisible();
		await page.getByRole('button', { name: 'Save' }).click();
		await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(3));
		expect(set.mock.calls[2][0]).toEqual({
			groupId: web,
			setting: {
				moduleId: 'simulate',
				enabled: true,
				configJson: '{"value":7}',
				interval: { seconds: 20n }
			},
			secrets: {},
			clearSecrets: []
		});
	});

	it('opens the module a suggestion names, with the agent suggestion', async () => {
		catalog();
		const data = settings();
		data.groups[1].available = ['simulate', 'smart'];
		vi.spyOn(modulesApi.modules, 'getModuleSettings').mockResolvedValue(data);
		render(ModuleSettingsPanel, {
			group: db,
			opening: { module: 'simulate', suggestion: '{"value":42}' }
		});
		// Not set up yet, but at the top with its form; the others stay folded.
		await expect.element(page.getByLabelText('Value')).toHaveValue('42');
		await expect.element(page.getByRole('button', { name: 'More modules (1)' })).toBeVisible();
	});

	it('opens nothing for a module the group does not offer', async () => {
		catalog();
		vi.spyOn(modulesApi.modules, 'getModuleSettings').mockResolvedValue(settings());
		render(ModuleSettingsPanel, { group: db, opening: { module: 'smart', suggestion: '{}' } });
		await expect
			.element(page.getByText("The nodes of this group haven't reported any modules yet."))
			.toBeVisible();
		expect(page.getByRole('button', { name: 'Save' }).elements()).toHaveLength(0);
	});

	it('lists the dismissed suggestions of a group and shows them again (V1-25)', async () => {
		catalog();
		const data = settings();
		data.groups[0].dismissedHints = ['smart'];
		const get = vi.spyOn(modulesApi.modules, 'getModuleSettings').mockResolvedValue(data);
		const show = vi
			.spyOn(modulesApi.modules, 'setModuleHintDismissed')
			.mockResolvedValue({} as never);
		render(ModuleSettingsPanel, { group: web });
		const list = page.getByTestId('dismissed-hints');
		await expect.element(list).toBeVisible();
		expect(list.elements()).toHaveLength(1);
		expect(list.element().textContent).toContain('Dismissed suggestions');
		await page.getByRole('button', { name: 'Show again: SMART' }).click();
		await vi.waitFor(() =>
			expect(show).toHaveBeenCalledWith({ groupId: web, moduleId: 'smart', dismissed: false })
		);
		await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
	});

	it('removes a module', async () => {
		catalog();
		vi.spyOn(modulesApi.modules, 'getModuleSettings').mockResolvedValue(settings());
		const remove = vi.spyOn(modulesApi.modules, 'removeGroupModule').mockResolvedValue({} as never);
		render(ModuleSettingsPanel, { group: web });
		await page.getByRole('button', { name: 'Remove: Test module (simulate)' }).click();
		await vi.waitFor(() =>
			expect(remove).toHaveBeenCalledWith({ groupId: web, moduleId: 'simulate' })
		);
	});
});

function nodeModules(over: MessageInitShape<typeof GetNodeModulesResponseSchema> = {}) {
	return create(GetNodeModulesResponseSchema, {
		groupId: web,
		builtin: ['simulate', 'smart'],
		settings: [
			{ moduleId: 'simulate', enabled: true },
			{ moduleId: 'smart', enabled: false }
		],
		health: [
			{
				moduleId: 'simulate',
				state: ModuleState.ERROR,
				reason: hostile,
				lastSuccess: timestampFromMs(Date.now() - 120_000)
			}
		],
		hints: [
			{
				moduleId: 'smart',
				reasons: ['process:smartd'],
				suggestedConfigJson: '{"exclude":["sdb"]}'
			},
			{ moduleId: 'simulate', reasons: ['process:simulate'] }
		],
		...over
	});
}

describe('NodeModules', () => {
	beforeEach(() => {
		switchLocale('en');
		vi.spyOn(api.metrics, 'listMetrics').mockResolvedValue(create(ListMetricsResponseSchema, {}));
	});
	afterEach(() => vi.restoreAllMocks());

	it('shows the state of each enabled module, the reason as text', async () => {
		asAdmin(false);
		vi.spyOn(modulesApi.modules, 'getNodeModules').mockResolvedValue(nodeModules());
		render(NodeModules, { nodeId: node, now: new Date() });
		await expect
			.element(page.getByRole('heading', { name: 'Test module (simulate)' }))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Help: Simulation' })).toBeVisible();
		await expect.element(page.getByTestId('module-state')).toHaveTextContent('Error');
		await expect.element(page.getByText('Last success 2 minutes ago')).toBeVisible();
		await expect.element(page.getByText(/⟨U\+202E⟩/)).toBeVisible();
		expect(document.querySelector('img[src="x"]')).toBeNull();
		// smart is set up but off: no section, but a suggestion.
		expect(page.getByRole('heading', { name: 'SMART' }).elements()).toHaveLength(0);
	});

	it('shows the toolbar of the charts only with a module running (V1.1-12)', async () => {
		asAdmin(false);
		const toolbar = createRawSnippet(() => ({ render: () => '<div data-testid="toolbar"></div>' }));
		const chart = createRawSnippet(() => ({ render: () => '<div></div>' }));
		const get = vi.spyOn(modulesApi.modules, 'getNodeModules').mockResolvedValue(nodeModules());
		const shown = await render(NodeModules, { nodeId: node, now: new Date(), toolbar, chart });
		await expect.element(page.getByTestId('toolbar')).toBeInTheDocument();
		await shown.unmount();

		get.mockResolvedValue(nodeModules({ settings: [{ moduleId: 'smart', enabled: false }] }));
		render(NodeModules, { nodeId: node, now: new Date(), toolbar, chart });
		await expect.element(page.getByText('The group of this node runs no module.')).toBeVisible();
		expect(page.getByTestId('toolbar').query()).toBeNull();
	});

	it('shows a module that recovers without reloading the page (V1.1-10)', async () => {
		asAdmin(false);
		const get = vi.spyOn(modulesApi.modules, 'getNodeModules').mockResolvedValue(nodeModules());
		render(NodeModules, { nodeId: node, now: new Date(), refreshMs: 50 });
		await expect.element(page.getByTestId('module-state')).toHaveTextContent('Error');

		get.mockResolvedValue(
			nodeModules({
				health: [
					{
						moduleId: 'simulate',
						state: ModuleState.OK,
						lastSuccess: timestampFromMs(Date.now())
					}
				]
			})
		);
		await expect.element(page.getByTestId('module-state')).toHaveTextContent('Running');
	});

	it('suggests modules the group does not run – admins can enable them', async () => {
		asAdmin(true);
		vi.spyOn(modulesApi.modules, 'getNodeModules').mockResolvedValue(nodeModules());
		render(NodeModules, { nodeId: node, now: new Date() });
		const hint = page.getByTestId('module-hint');
		await expect.element(hint).toBeVisible();
		expect(hint.element().textContent).toContain('SMART detected – enable the module?');
		expect(hint.elements()).toHaveLength(1);
		await expect.element(hint.getByText('Seen: process:smartd')).toBeVisible();
		const link = hint.getByRole('link', { name: 'Enable' }).element() as HTMLAnchorElement;
		const q = new URL(link.href).searchParams;
		expect(new URL(link.href).pathname).toBe(`/groups/${web}`);
		expect([q.get('module'), q.get('suggest')]).toEqual(['smart', '{"exclude":["sdb"]}']);
	});

	it('lets admins dismiss a suggestion for the group (V1-25)', async () => {
		asAdmin(true);
		const get = vi
			.spyOn(modulesApi.modules, 'getNodeModules')
			.mockResolvedValueOnce(nodeModules())
			.mockResolvedValue(nodeModules({ hints: [] }));
		const dismiss = vi
			.spyOn(modulesApi.modules, 'setModuleHintDismissed')
			.mockResolvedValue({} as never);
		render(NodeModules, { nodeId: node, now: new Date() });
		await page
			.getByRole('button', { name: 'Dismiss the SMART suggestion for all nodes of the group' })
			.click();
		await vi.waitFor(() =>
			expect(dismiss).toHaveBeenCalledWith({ groupId: web, moduleId: 'smart', dismissed: true })
		);
		await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
		await vi.waitFor(() => expect(page.getByTestId('module-hint').elements()).toHaveLength(0));
	});

	it('asks viewers to see an admin, and says when the host forbids modules', async () => {
		asAdmin(false);
		vi.spyOn(modulesApi.modules, 'getNodeModules').mockResolvedValue(nodeModules({ vetoed: true }));
		render(NodeModules, { nodeId: node, now: new Date() });
		await expect.element(page.getByText('An admin can turn it on for the group.')).toBeVisible();
		await expect.element(page.getByText(/allow_modules = false/)).toBeVisible();
		expect(page.getByRole('link', { name: 'Enable' }).elements()).toHaveLength(0);
		expect(page.getByRole('button', { name: /^Dismiss/ }).elements()).toHaveLength(0);
	});

	it('says when nothing runs', async () => {
		asAdmin(false);
		vi.spyOn(modulesApi.modules, 'getNodeModules').mockResolvedValue(
			nodeModules({ builtin: [], settings: [], health: [], hints: [] })
		);
		render(NodeModules, { nodeId: node, now: new Date() });
		await expect.element(page.getByText('The group of this node runs no module.')).toBeVisible();
		await expect.element(page.getByText(/hasn't reported yet which modules/)).toBeVisible();
	});
});

describe('FleetModuleHints', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => vi.restoreAllMocks());

	it('lists the suggestions of the fleet, host names as text', async () => {
		asAdmin(true);
		vi.spyOn(modulesApi.modules, 'listModuleHints').mockResolvedValue(
			create(ListModuleHintsResponseSchema, {
				hints: [
					{
						nodeId: node,
						hostname: 'web-01\u202E',
						groupId: web,
						hint: { moduleId: 'smart', reasons: ['process:smartd'] }
					}
				]
			})
		);
		render(FleetModuleHints);
		// V1-27: folded to one line naming the hosts until opened.
		const show = page.getByRole('button', { name: 'Show' });
		await expect.element(show).toHaveAttribute('aria-expanded', 'false');
		expect(page.getByTestId('fleet-module-hint').elements()).toHaveLength(0);
		await expect.element(page.getByText('web-01⟨U+202E⟩')).toBeVisible();
		await show.click();
		await expect.element(page.getByTestId('fleet-module-hint')).toBeVisible();
		expect(page.getByTestId('fleet-module-hint').element().textContent).toContain(
			'SMART detected on web-01⟨U+202E⟩ – enable the module?'
		);
		await expect.element(page.getByRole('link', { name: 'Enable' })).toBeVisible();
	});

	it('lets admins dismiss a suggestion for the group of a node (V1-25)', async () => {
		asAdmin(true);
		const other = '0193f5a0-0000-7000-8000-000000000002';
		const third = '0193f5a0-0000-7000-8000-000000000003';
		vi.spyOn(modulesApi.modules, 'listModuleHints').mockResolvedValue(
			create(ListModuleHintsResponseSchema, {
				hints: [
					{ nodeId: node, hostname: 'web-01', groupId: web, hint: { moduleId: 'smart' } },
					{ nodeId: other, hostname: 'web-02', groupId: web, hint: { moduleId: 'smart' } },
					{ nodeId: other, hostname: 'web-02', groupId: web, hint: { moduleId: 'simulate' } },
					{ nodeId: third, hostname: 'db-01', groupId: db, hint: { moduleId: 'smart' } }
				]
			})
		);
		const dismiss = vi
			.spyOn(modulesApi.modules, 'setModuleHintDismissed')
			.mockRejectedValueOnce(new ConnectError('down', Code.Unavailable))
			.mockResolvedValue({} as never);
		render(FleetModuleHints);
		await page.getByRole('button', { name: 'Show' }).click();
		const button = page.getByRole('button', {
			name: 'Dismiss the SMART suggestion for the group of web-01'
		});
		await button.click();
		await expect.element(page.getByRole('alert')).toBeVisible();
		expect(page.getByTestId('fleet-module-hint').elements()).toHaveLength(4);
		await button.click();
		await vi.waitFor(() =>
			expect(dismiss).toHaveBeenLastCalledWith({ groupId: web, moduleId: 'smart', dismissed: true })
		);
		// Every node of the group loses it; other modules and groups keep theirs.
		await vi.waitFor(() =>
			expect(page.getByTestId('fleet-module-hint').elements()).toHaveLength(2)
		);
		const left = page
			.getByTestId('fleet-module-hint')
			.elements()
			.map((e) => e.textContent ?? '');
		expect(left[0]).toContain('Test module (simulate) detected on web-02');
		expect(left[1]).toContain('SMART detected on db-01');
		expect(page.getByRole('alert').elements()).toHaveLength(0);
	});

	it('offers viewers no dismissing', async () => {
		asAdmin(false);
		vi.spyOn(modulesApi.modules, 'listModuleHints').mockResolvedValue(
			create(ListModuleHintsResponseSchema, {
				hints: [{ nodeId: node, hostname: 'web-01', groupId: web, hint: { moduleId: 'smart' } }]
			})
		);
		render(FleetModuleHints);
		await page.getByRole('button', { name: 'Show' }).click();
		await expect.element(page.getByTestId('fleet-module-hint')).toBeVisible();
		expect(page.getByRole('button', { name: /^Dismiss/ }).elements()).toHaveLength(0);
	});

	it('shows nothing without suggestions or when they fail', async () => {
		vi.spyOn(modulesApi.modules, 'listModuleHints').mockRejectedValue(new Error('down'));
		render(FleetModuleHints);
		await new Promise((r) => setTimeout(r, 50));
		expect(page.getByTestId('fleet-module-hint').elements()).toHaveLength(0);
	});
});
