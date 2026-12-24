import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import { AlertSchema, AlertState, type Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import { NodeSummarySchema } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import FleetSituation from './FleetSituation.svelte';
import NodeTile from './NodeTile.svelte';

const now = Date.parse('2026-11-28T12:00:00Z');
const id = (n: number) => `0193f5a0-0000-7000-8000-00000000000${n}`;

function node(n: number, hostname: string, extra: { online?: boolean; cpu?: number } = {}) {
	return create(NodeSummarySchema, {
		nodeId: id(n),
		hostname,
		groupName: 'web',
		online: extra.online ?? true,
		lastSeenAt: timestampFromMs(now - 5 * 60_000),
		figures: { cpuBusyRatio: extra.cpu ?? 0.1, memoryUsedRatio: 0.2, filesystemMaxUsedRatio: 0.3 }
	});
}

const alert = (ruleId: string, en: string, dimension = ''): Alert =>
	create(AlertSchema, {
		key: { ruleId, nodeId: id(3), dimension },
		state: AlertState.CRITICAL,
		ruleName: { de: en, en }
	});

// V1.1-16: each node once – the tile says why it needs attention.
describe('NodeTile', () => {
	beforeEach(() => switchLocale('en'));

	it('names its open alerts, each rule once, and its group; host names as text', async () => {
		render(NodeTile, {
			node: node(3, 'web-01‮'),
			now: new Date(now),
			status: 'critical',
			group: true,
			alerts: [
				alert('security.ssh.bruteforce', 'SSH brute force', 'ip=192.0.2.7'),
				alert('security.ssh.bruteforce', 'SSH brute force', 'ip=192.0.2.8'),
				alert('system.cpu.usage_high', 'High CPU usage')
			]
		});
		const tile = page.getByRole('article');
		await expect.element(tile).toMatchTextContent(/web-01⟨U\+202E⟩/);
		await expect.element(tile).toMatchTextContent('Critical');
		await expect.element(tile).toMatchTextContent(/web ·/);
		const alerts = tile.getByRole('list', { name: 'Open alerts' });
		expect(alerts.getByRole('listitem').elements()).toHaveLength(2);
		await expect.element(alerts).toMatchTextContent(/SSH brute force\s*×2.*High CPU usage/);
	});

	it('stays quiet without alerts and labels the CPU trend', async () => {
		render(NodeTile, {
			node: node(1, 'ok-01'),
			now: new Date(now),
			sparkline: { values: [0.1, 0.2, 0.3], times: [1, 2, 3].map((i) => now - i * 60_000) }
		});
		await expect.element(page.getByText('CPU 15 min')).toBeVisible();
		expect(page.getByRole('list', { name: 'Open alerts' }).elements()).toHaveLength(0);
		await expect.element(page.getByRole('article')).not.toMatchTextContent(/web ·/);
	});
});

describe('FleetSituation', () => {
	beforeEach(() => switchLocale('en'));
	const counters = createRawSnippet(() => ({ render: () => '<span>counters</span>' }));
	const quiet = { securityNodes: 0, rebootNodes: 0, anomalyRate: undefined, counters };

	it('says all is well in one sentence', async () => {
		render(FleetSituation, {
			...quiet,
			total: 4,
			attention: 0,
			worst: undefined,
			openAlerts: 0
		});
		await expect.element(page.getByRole('heading', { name: 'All good' })).toBeVisible();
		await expect.element(page.getByText('All 4 nodes run without findings.')).toBeVisible();
		expect(page.getByRole('list', { name: 'Also pending' }).elements()).toHaveLength(0);
	});

	it('counts the nodes with findings and links what else is pending', async () => {
		render(FleetSituation, {
			...quiet,
			total: 4,
			attention: 1,
			worst: 'critical',
			openAlerts: 2,
			securityNodes: 3
		});
		await expect
			.element(page.getByRole('heading', { name: 'Nodes with findings: 1' }))
			.toBeVisible();
		// The counters say the rest (V1.1-16).
		expect(page.getByText(/without findings/).elements()).toHaveLength(0);
		await expect
			.element(page.getByRole('link', { name: 'Open alerts: 2' }))
			.toHaveAttribute('href', '/alerts');
		await expect
			.element(page.getByRole('link', { name: '3 nodes with security updates' }))
			.toHaveAttribute('href', '/updates');
	});

	it('names a finding many nodes share once, with the way to its alerts', async () => {
		render(FleetSituation, {
			...quiet,
			total: 14,
			attention: 13,
			worst: 'warning',
			openAlerts: 14,
			cause: { alert: alert('security.enrollment.token_used', 'Enrollment token used'), nodes: 13 }
		});
		await expect
			.element(page.getByRole('link', { name: 'Enrollment token used: 13 nodes' }))
			.toHaveAttribute('href', '/alerts?q=Enrollment+token+used');
	});
});
