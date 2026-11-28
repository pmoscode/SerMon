import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { api } from '#lib/api/client.js';
import { AlertSchema, AlertState } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import { NodeSchema } from '#lib/api/gen/sermon/web/v1/node_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import NodeOverview from './NodeOverview.svelte';

const now = Date.parse('2026-11-28T12:00:00Z');
const base = {
	id: '0193f5a0-0000-7000-8000-000000000001',
	hostname: 'web-01',
	online: true,
	figures: { cpuBusyRatio: 0.1, memoryUsedRatio: 0.2, filesystemMaxUsedRatio: 0.3 }
};

describe('NodeOverview', () => {
	beforeEach(() => {
		switchLocale('en');
		vi.spyOn(api.metrics, 'queryMetrics').mockResolvedValue({ series: [] } as never);
	});
	afterEach(() => vi.restoreAllMocks());

	it('says when nothing is unusual and shows the four charts', async () => {
		render(NodeOverview, {
			node: create(NodeSchema, base),
			now: new Date(now),
			alerts: [],
			onTab: () => {}
		});
		await expect.element(page.getByText(/Nothing unusual/)).toBeVisible();
		for (const name of ['CPU by mode', 'Memory', 'Network', 'Disks']) {
			await expect.element(page.getByRole('figure', { name })).toBeVisible();
		}
	});

	it('lists the findings and leads to the area of each', async () => {
		const onTab = vi.fn();
		const alert = create(AlertSchema, {
			key: { ruleId: 'security.ssh.bruteforce', nodeId: base.id, dimension: '' },
			state: AlertState.CRITICAL,
			since: timestampFromMs(now - 120_000)
		});
		render(NodeOverview, {
			node: create(NodeSchema, {
				...base,
				figures: { ...base.figures, filesystemMaxUsedRatio: 0.93 },
				lockedAt: timestampFromMs(now)
			}),
			now: new Date(now),
			alerts: [alert],
			ruleName: () => 'SSH brute force',
			onTab
		});
		const findings = page.getByRole('region', { name: 'Findings' });
		await expect.element(findings).toMatchTextContent(/Locked/);
		await expect.element(findings).toMatchTextContent(/Disk\s*93\s?%/);
		await expect.element(findings).toMatchTextContent(/SSH brute force.*2 minutes ago/);
		await page.getByRole('button', { name: 'Details' }).click();
		expect(onTab).toHaveBeenCalledWith('disk');
		await page.getByRole('button', { name: 'Identity' }).click();
		expect(onTab).toHaveBeenCalledWith('identity');
	});
});
