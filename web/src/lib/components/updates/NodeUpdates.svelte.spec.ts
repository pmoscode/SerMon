import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError } from '@connectrpc/connect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import {
	AgentInfoSchema,
	GetNodeUpdatesResponseSchema,
	InstallMethod,
	UpdateAgentsResponseSchema,
	ListUpdateRunsResponseSchema,
	RebootNodesResponseSchema,
	StartUpdatesResponseSchema,
	UpdateAvailability,
	UpdateRunKind,
	UpdateRunSchema,
	UpdateRunState,
	UpdateScope
} from '#lib/api/gen/sermon/web/v1/update_pb.js';
import { UpdateStatus } from '#lib/api/gen/sermon/web/v1/update_status_pb.js';
import { AgentChannel } from '#lib/api/gen/sermon/web/v1/update_policy_pb.js';
import { updatesApi } from '#lib/api/updates.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { sessionState } from '#lib/stores/session.svelte.js';
import { stepUpState } from '#lib/stores/stepup.svelte.js';
import { fakeSession, stepUpError } from '#lib/test/fakes.js';
import NodeUpdates from './NodeUpdates.svelte';

const now = Date.UTC(2026, 10, 22, 12, 0, 0);
const group = '0193f5a0-0000-7000-8000-0000000000c1';
const nodeId = '0193f5a0-0000-7000-8000-0000000000d1';

function report(over: { remoteUpdates?: boolean; remoteReboot?: boolean } = {}) {
	return create(GetNodeUpdatesResponseSchema, {
		node: {
			nodeId,
			status: UpdateStatus.SECURITY,
			availability: UpdateAvailability.LISTED,
			totalCount: 3,
			securityCount: 1,
			rebootRequired: true,
			rebootReason: 'linux-image-6.12',
			collectedAt: timestampFromMs(now - 3_600_000),
			permissions: {
				remoteUpdates: over.remoteUpdates ?? true,
				remoteReboot: over.remoteReboot ?? true
			}
		},
		packages: [
			{
				name: 'openssl',
				installedVersion: '3.0.1',
				candidateVersion: '3.0.2',
				source: 'trixie-security',
				security: true
			},
			// From a hostile package source: markup stays text, a bidi override shows up.
			{
				name: '<img src=x onerror=alert(1)>',
				installedVersion: '1',
				candidateVersion: '2',
				source: 'evil\u202eliam'
			},
			{ name: 'vim', installedVersion: '9.1', candidateVersion: '9.2', source: 'trixie' }
		]
	});
}

function rights(update: string[], reboot: string[] = update) {
	sessionState.current = { ...fakeSession(), runUpdatesGroupIds: update, rebootGroupIds: reboot };
	sessionState.status = 'authenticated';
}

function show(pollMs?: number) {
	render(NodeUpdates, { nodeId, groupId: group, now: new Date(now), pollMs });
}

/** The report with a reboot that waits for the node (V1.1-05). */
function withOpenReboot() {
	const r = report();
	r.openRuns = [
		create(UpdateRunSchema, {
			runId: 'r1',
			nodeId,
			kind: UpdateRunKind.REBOOT,
			state: UpdateRunState.PENDING,
			createTime: timestampFromMs(now - 60_000)
		})
	];
	return r;
}

describe('NodeUpdates', () => {
	beforeEach(() => {
		switchLocale('en');
		vi.spyOn(updatesApi.updates, 'listUpdateRuns').mockResolvedValue(
			create(ListUpdateRunsResponseSchema, {})
		);
	});
	afterEach(() => {
		vi.restoreAllMocks();
		if (stepUpState.open) stepUpState.finish(false);
		sessionState.current = undefined;
		sessionState.status = 'unknown';
	});

	it('shows the report with the packages as text, actions only with the right', async () => {
		rights([]);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(report());
		show();
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent('1 security updates (3 in all)');
		await expect.element(page.getByText('linux-image-6.12', { exact: false })).toBeVisible();
		await expect.element(page.getByText('<img src=x onerror=alert(1)>')).toBeVisible();
		expect(document.querySelector('img')).toBeNull();
		await expect.element(page.getByText('evil\u202eliam')).not.toBeInTheDocument();
		await expect.element(page.getByText(/^evil.+liam$/)).toBeVisible();
		await expect.element(page.getByText('security', { exact: true })).toBeVisible();
		for (const name of ['Update now', 'List again', 'Reboot']) {
			expect(page.getByRole('button', { name, exact: true }).elements()).toHaveLength(0);
		}
	});

	it('filters the packages by name and to the security updates', async () => {
		rights([]);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(report());
		show();
		const table = page.getByRole('table', { name: 'Available updates' });
		await expect.element(table.getByRole('cell', { name: 'vim', exact: true })).toBeVisible();
		await page.getByRole('checkbox', { name: 'Security updates only' }).click();
		await expect
			.element(table.getByRole('cell', { name: 'vim', exact: true }))
			.not.toBeInTheDocument();
		await expect.element(table.getByRole('cell', { name: /^openssl/ })).toBeVisible();
		await page.getByRole('checkbox', { name: 'Security updates only' }).click();
		await page.getByLabelText('Filter packages').fill('VI');
		await expect.element(table.getByRole('cell', { name: 'vim', exact: true })).toBeVisible();
		await expect.element(table.getByRole('cell', { name: /^openssl/ })).not.toBeInTheDocument();
	});

	it('updates after a confirmation with the package list and a step-up', async () => {
		rights([group]);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(report());
		const start = vi
			.spyOn(updatesApi.updates, 'startUpdates')
			.mockRejectedValueOnce(stepUpError())
			.mockResolvedValueOnce(create(StartUpdatesResponseSchema, { rolloutIds: ['r'] }));
		show();
		await page.getByRole('button', { name: 'Update now' }).click();
		expect(start).not.toHaveBeenCalled();
		// The confirmation lists the security update only, by default.
		const confirm = page.getByRole('table', { name: 'These packages will be updated' });
		await expect.element(confirm.getByRole('cell', { name: /^openssl/ })).toBeVisible();
		await expect.element(confirm.getByRole('cell', { name: 'vim' })).not.toBeInTheDocument();
		await page.getByRole('radio', { name: 'All updates (3)' }).click();
		await expect.element(confirm.getByRole('cell', { name: 'vim' })).toBeVisible();
		await page.getByRole('checkbox', { name: 'Reboot afterwards if needed' }).click();
		await page.getByRole('button', { name: 'Update 3 packages' }).click();
		await vi.waitFor(() => expect(stepUpState.open).toBe(true));
		stepUpState.finish(true);
		await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(2));
		expect(start.mock.calls[1][0]).toEqual({
			nodeIds: [nodeId],
			scope: UpdateScope.ALL,
			reboot: true
		});
		await expect.element(page.getByText(/Started/)).toBeVisible();
	});

	it('says what the host forbids and locks the buttons', async () => {
		rights([group]);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(
			report({ remoteUpdates: false, remoteReboot: false })
		);
		show();
		await expect.element(page.getByText(/allows no remote updates/)).toBeVisible();
		await expect.element(page.getByText(/allows no remote reboot/)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Update now' })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Reboot' })).toBeDisabled();
	});

	it('offers no reboot without the reboot right', async () => {
		rights([group], []);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(report());
		show();
		await page.getByRole('button', { name: 'Update now' }).click();
		await expect
			.element(page.getByRole('checkbox', { name: 'Reboot afterwards if needed' }))
			.toBeDisabled();
		expect(page.getByRole('button', { name: 'Reboot', exact: true }).elements()).toHaveLength(0);
	});

	it('reboots with a reason', async () => {
		rights([group]);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates')
			.mockResolvedValueOnce(report())
			.mockResolvedValue(withOpenReboot());
		const reboot = vi
			.spyOn(updatesApi.updates, 'rebootNodes')
			.mockResolvedValue(create(RebootNodesResponseSchema, { runIds: ['x'] }));
		show(60_000);
		await page.getByRole('button', { name: 'Reboot', exact: true }).click();
		const confirm = page.getByRole('button', { name: 'Reboot in a minute' });
		await expect.element(confirm).toBeDisabled();
		await page.getByLabelText(/Reason/).fill('  kernel 6.12  ');
		await confirm.click();
		await vi.waitFor(() =>
			expect(reboot).toHaveBeenCalledWith({ nodeIds: [nodeId], reason: 'kernel 6.12' })
		);
		// The run is shown at once (V1.1-05), not only with the next poll.
		await expect
			.element(page.getByRole('status', { name: 'In progress' }))
			.toMatchTextContent(/Reboot: waiting for the agent/);
	});

	it('puts packages, agent and runs into sections of their own (V1.1-12)', async () => {
		rights([]);
		const r = report();
		r.agent = create(AgentInfoSchema, { version: '1.0.0', installMethod: InstallMethod.SCRIPT });
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(r);
		show();
		const updates = page.getByRole('region', { name: 'Updates' });
		await expect.element(updates.getByText('linux-image-6.12', { exact: false })).toBeVisible();
		const agent = page.getByRole('region', { name: 'Agent' });
		await expect.element(agent.getByText('1.0.0', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Runs' })).toBeVisible();
		for (const name of ['Updates', 'Agent', 'Runs'])
			await expect
				.element(page.getByRole('heading', { level: 2, name: new RegExp(`^${name}`) }))
				.toBeInTheDocument();
		expect(updates.element().contains(agent.element())).toBe(false);
	});

	it("shows the agent and updates it to the channel's release after a step-up", async () => {
		rights([group]);
		const r = report();
		r.agent = create(AgentInfoSchema, {
			version: '1.0.0',
			installMethod: InstallMethod.SCRIPT,
			channel: AgentChannel.BETA,
			latest: '1.1.0-rc.1',
			target: '1.1.0-rc.1'
		});
		r.node!.permissions!.selfUpdate = true;
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(r);
		const update = vi
			.spyOn(updatesApi.updates, 'updateAgents')
			.mockRejectedValueOnce(stepUpError())
			.mockResolvedValueOnce(create(UpdateAgentsResponseSchema, { runIds: ['x'] }));
		show();
		await expect.element(page.getByText('by install.sh – updates itself')).toBeVisible();
		await expect.element(page.getByText('beta', { exact: true })).toBeVisible();
		await page.getByRole('button', { name: 'Update the agent to 1.1.0-rc.1' }).click();
		await vi.waitFor(() => expect(stepUpState.open).toBe(true));
		stepUpState.finish(true);
		await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(2));
		expect(update.mock.calls[1][0]).toEqual({ nodeIds: [nodeId] });
		await expect.element(page.getByText(/the agent fetches the new version/)).toBeVisible();
	});

	it('offers no agent update for a package or without a newer release', async () => {
		rights([group]);
		const r = report();
		r.agent = create(AgentInfoSchema, {
			version: '1.0.0',
			installMethod: InstallMethod.PACKAGE,
			latest: '1.1.0'
		});
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(r);
		show();
		await expect.element(page.getByText(/package manager updates it/)).toBeVisible();
		expect(page.getByRole('button', { name: /Update the agent/ }).elements()).toHaveLength(0);
		// A viewer sees a newer release but can't update.
		rights([]);
		r.agent.installMethod = InstallMethod.SCRIPT;
		r.agent.target = '1.1.0';
		show();
		await expect.element(page.getByText('by install.sh – updates itself')).toBeVisible();
		expect(page.getByRole('button', { name: /Update the agent/ }).elements()).toHaveLength(0);
	});

	it('shows the root helper and warns when it is older than the agent', async () => {
		rights([]);
		const r = report();
		r.agent = create(AgentInfoSchema, {
			version: '1.1.0',
			installMethod: InstallMethod.SCRIPT,
			helperVersion: '1.0.0',
			helperOutdated: true
		});
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(r);
		show();
		const agent = page.getByRole('region', { name: 'Agent' });
		await expect.element(agent.getByText('Root helper')).toBeVisible();
		await expect.element(agent.getByText('1.0.0', { exact: true })).toBeVisible();
		await expect
			.element(
				agent.getByText(
					'The root helper is older than the agent. Newer helpers update themselves with the agent – this one needs install.sh once more.'
				)
			)
			.toBeVisible();
	});

	it('shows a root helper as new as the agent without warning', async () => {
		rights([]);
		const r = report();
		r.agent = create(AgentInfoSchema, {
			version: '1.1.0',
			installMethod: InstallMethod.SCRIPT,
			helperVersion: '1.1.0'
		});
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(r);
		show();
		const agent = page.getByRole('region', { name: 'Agent' });
		await expect.element(agent.getByText('Root helper')).toBeVisible();
		expect(page.getByText(/root helper is older/).elements()).toHaveLength(0);
	});

	it('shows no root helper the agent does not report', async () => {
		rights([]);
		const r = report();
		r.agent = create(AgentInfoSchema, { version: '1.1.0', installMethod: InstallMethod.SCRIPT });
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(r);
		show();
		const agent = page.getByRole('region', { name: 'Agent' });
		await expect.element(agent.getByText('Version', { exact: true })).toBeVisible();
		expect(agent.getByText('Root helper').elements()).toHaveLength(0);
	});

	it('asks for a new list and says when it is too soon', async () => {
		rights([group]);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(report());
		vi.spyOn(updatesApi.updates, 'refreshUpdateInfo').mockRejectedValue(
			new ConnectError('too soon', Code.ResourceExhausted)
		);
		show();
		await page.getByRole('button', { name: 'List again' }).click();
		await expect.element(page.getByRole('alert')).toMatchTextContent(/a moment ago/);
	});

	it('says when the organization has paused its updates', async () => {
		rights([group]);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(report());
		vi.spyOn(updatesApi.updates, 'rebootNodes').mockRejectedValue(
			new ConnectError('updates are paused', Code.FailedPrecondition)
		);
		show();
		await page.getByRole('button', { name: 'Reboot', exact: true }).click();
		await page.getByLabelText(/Reason/).fill('kernel');
		await page.getByRole('button', { name: 'Reboot in a minute' }).click();
		await expect.element(page.getByRole('alert')).toMatchTextContent(/updates are paused/);
	});

	it("offers to cancel a waiting run in the node's group", async () => {
		rights([group]);
		vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(report());
		vi.spyOn(updatesApi.updates, 'listUpdateRuns').mockResolvedValue(
			create(ListUpdateRunsResponseSchema, {
				runs: [{ runId: 'r1', nodeId, kind: UpdateRunKind.UPDATE, state: UpdateRunState.PENDING }]
			})
		);
		show();
		await expect.element(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
	});

	// V1.1-05: what runs comes from the server, so leaving the page and coming back shows it again.
	it('shows what is under way, locks the actions and asks again until it is done', async () => {
		rights([group]);
		const get = vi
			.spyOn(updatesApi.updates, 'getNodeUpdates')
			.mockResolvedValueOnce(withOpenReboot())
			.mockResolvedValue(report());
		const runs = vi.spyOn(updatesApi.updates, 'listUpdateRuns');
		show(50);
		const band = page.getByRole('status', { name: 'In progress' });
		await expect.element(band).toMatchTextContent(/Reboot: waiting for the agent/);
		await expect.element(page.getByRole('button', { name: 'Update now' })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Reboot', exact: true })).toBeDisabled();
		await expect.element(page.getByText('Locked while a run is under way.')).toBeVisible();

		await expect.element(page.getByText('Done – the result is in the history.')).toBeVisible();
		expect(band.query()).toBeNull();
		expect(get.mock.calls.length).toBeGreaterThanOrEqual(2);
		expect(runs.mock.calls.length).toBeGreaterThanOrEqual(2);
		await expect.element(page.getByRole('button', { name: 'Update now' })).toBeEnabled();
	});

	it('asks for the refresh at once and keeps "List again" locked while it waits', async () => {
		rights([group]);
		const waiting = report();
		waiting.refresh = {
			$typeName: 'sermon.web.v1.UpdateRefresh',
			state: UpdateRunState.PENDING,
			createdBy: ''
		};
		vi.spyOn(updatesApi.updates, 'getNodeUpdates')
			.mockResolvedValueOnce(report())
			.mockResolvedValue(waiting);
		vi.spyOn(updatesApi.updates, 'refreshUpdateInfo').mockResolvedValue({} as never);
		show(60_000);
		await page.getByRole('button', { name: 'List again' }).click();
		await expect
			.element(page.getByRole('status', { name: 'In progress' }))
			.toMatchTextContent(/List again: waiting for the agent/);
		await expect.element(page.getByRole('button', { name: 'List again' })).toBeDisabled();
		// A refresh blocks no update.
		await expect.element(page.getByRole('button', { name: 'Update now' })).toBeEnabled();
	});

	it('asks nothing while the tab is hidden', async () => {
		rights([group]);
		const get = vi.spyOn(updatesApi.updates, 'getNodeUpdates').mockResolvedValue(withOpenReboot());
		const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
		show(30);
		await expect.element(page.getByRole('status', { name: 'In progress' })).toBeVisible();
		await new Promise((r) => setTimeout(r, 200));
		expect(get).toHaveBeenCalledTimes(1);
		hidden.mockReturnValue(false);
		await vi.waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(1));
	});
});
