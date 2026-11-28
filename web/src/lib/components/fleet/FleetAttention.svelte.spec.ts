import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import { attention } from '#lib/alerts/attention.js';
import { AlertSchema, AlertState } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import { NodeSummarySchema } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import FleetAttention from './FleetAttention.svelte';
import FleetSituation from './FleetSituation.svelte';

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

const brute = create(AlertSchema, {
	key: { ruleId: 'security.ssh.bruteforce', nodeId: id(3), dimension: '' },
	state: AlertState.CRITICAL,
	ruleName: { de: 'SSH-Brute-Force', en: 'SSH brute force' }
});

describe('FleetAttention', () => {
	beforeEach(() => switchLocale('en'));

	it('names why each node needs attention, worst first, host names as text', async () => {
		const items = attention(
			[
				node(1, 'ok-01'),
				node(2, 'busy-01', { cpu: 0.85 }),
				node(3, 'web-01‮'),
				node(4, 'gone-01', { online: false })
			],
			[brute]
		);
		render(FleetAttention, { items, now: new Date(now) });

		const rows = page.getByTestId('fleet-attention');
		expect(rows.elements()).toHaveLength(3);
		await expect.element(rows.nth(0)).toMatchTextContent(/web-01⟨U\+202E⟩.*SSH brute force/);
		await expect.element(rows.nth(1)).toMatchTextContent(/busy-01.*CPU 85\s?%/);
		await expect.element(rows.nth(2)).toMatchTextContent(/gone-01.*Last seen 5 minutes ago/);
		await expect
			.element(page.getByRole('link', { name: 'View busy-01' }))
			.toHaveAttribute('href', `/nodes/${id(2)}`);
	});

	it('shows the five worst and the rest on demand', async () => {
		const items = attention(
			Array.from({ length: 7 }, (_, i) => node(i, `n-0${i}`, { online: false })),
			[]
		);
		render(FleetAttention, { items, now: new Date(now) });

		expect(page.getByTestId('fleet-attention').elements()).toHaveLength(5);
		await page.getByRole('button', { name: 'Show all 7' }).click();
		expect(page.getByTestId('fleet-attention').elements()).toHaveLength(7);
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
		await expect.element(page.getByText('3 of 4 nodes run without findings.')).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Open alerts: 2' }))
			.toHaveAttribute('href', '/alerts');
		await expect
			.element(page.getByRole('link', { name: '3 nodes with security updates' }))
			.toHaveAttribute('href', '/updates');
	});
});
