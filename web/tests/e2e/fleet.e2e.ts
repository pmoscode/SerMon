import AxeBuilder from '@axe-core/playwright';
import { installed, mockApi, unauthenticated } from './api';
import { expect, expectNoSideScroll, test } from './fixtures';

const group = (id: string, name: string) => ({
	groupId: id,
	groupName: name,
	osId: 'debian',
	osVersion: '13'
});
const nodes = [
	{
		nodeId: '0193f5a0-0000-7000-8000-000000000001',
		hostname: 'web-01',
		...group('g1', 'web'),
		tags: { env: 'prod', role: 'web' },
		online: true,
		figures: {
			cpuBusyRatio: 0.23,
			memoryUsedRatio: 0.41,
			filesystemMaxUsedRatio: 0.55,
			loadPerCpu: 0.3,
			uptimeSeconds: 90000,
			networkReceiveBytesPerSecond: 125000,
			networkTransmitBytesPerSecond: 40000
		}
	},
	{
		nodeId: '0193f5a0-0000-7000-8000-000000000002',
		hostname: 'web-02',
		...group('g1', 'web'),
		tags: { env: 'staging', role: 'web' },
		online: true,
		figures: {
			cpuBusyRatio: 0.93,
			memoryUsedRatio: 0.5,
			filesystemMaxUsedRatio: 0.2,
			uptimeSeconds: 3600
		}
	},
	{
		nodeId: '0193f5a0-0000-7000-8000-000000000003',
		hostname: 'db-01',
		...group('g2', 'db'),
		online: false,
		lastSeenAt: new Date(Date.now() - 600_000).toISOString()
	}
];

const fleetApi = {
	...installed(true),
	'FleetService/GetFleetSummary': () => ({ json: { total: 3, online: 2, offline: 1, nodes } }),
	'MetricsService/QueryMetrics': () => ({
		json: {
			series: [
				{ nodeId: nodes[0].nodeId, points: [{ avg: 800000 }, { avg: 700000 }, { avg: 750000 }] }
			]
		}
	})
};

test.describe('fleet overview (mocked API)', () => {
	test('shows tiles with status, filters and a table', async ({ page }) => {
		await mockApi(page, fleetApi);
		await page.goto('/fleet');

		const tiles = page.getByRole('article');
		await expect(tiles).toHaveCount(3);
		await expect(tiles.filter({ hasText: 'web-02' })).toContainText('Critical');
		// V1-27, V1.1-16: the situation first, then what needs attention, then the others by group –
		// each node once, the findings counted once.
		await expect(page.getByRole('heading', { name: 'Nodes with findings: 2' })).toBeVisible();
		const attention = page.getByRole('region', { name: 'Needs attention' }).getByRole('article');
		await expect(attention).toHaveCount(2);
		await expect(attention.first()).toContainText(/web-02[\s\S]*web ·[\s\S]*CPU\s*93\s?%/);
		await expect(attention.nth(1)).toContainText(/db-01[\s\S]*Last seen 10 minutes ago/);
		await expect(page.getByRole('link', { name: 'web-02' })).toHaveCount(1);
		// The group of the healthy one says that another of its nodes stands above.
		await expect(page.getByRole('heading', { name: /^web \(1 of 2\)/ })).toBeVisible();
		await expect(page.getByRole('heading', { name: /^db \(/ })).toHaveCount(0);
		await page.getByRole('button', { name: /^web/ }).click();
		await expect(tiles).toHaveCount(2);
		await page.getByRole('button', { name: /^web/ }).click();
		await expect(tiles).toHaveCount(3);
		// The curve next to the uptime says what it is.
		await expect(tiles.filter({ hasText: 'web-01' })).toContainText('CPU 15 min');
		await page.screenshot({ path: 'test-results/fleet-tiles.png', fullPage: true });
		let results = await new AxeBuilder({ page }).analyze();
		expect(results.violations).toEqual([]);
		await expectNoSideScroll(page);

		const summary = page.getByRole('group', { name: 'Summary' });
		await summary.getByRole('button', { name: /Offline/ }).click();
		await expect(tiles).toHaveCount(1);
		await summary.getByRole('button', { name: /Nodes/ }).click();
		await page.getByLabel('Search').fill('web-01');
		await expect(tiles).toHaveCount(1);
		await page.getByLabel('Search').fill('');
		await page.getByLabel('Group').selectOption('db');
		await expect(tiles).toHaveCount(1);
		await page.getByLabel('Group').selectOption('');
		// Tags (M2-29): shown on the tile, one pair as a filter, found by the search.
		await expect(
			tiles.filter({ hasText: 'web-01' }).getByRole('list', { name: 'Tags' })
		).toContainText('env=prod');
		await page.getByLabel('Tag', { exact: true }).selectOption('env=prod');
		await expect(tiles).toHaveCount(1);
		await expect(tiles.first()).toContainText('web-01');
		// With a filter there is one list: the nodes shown are what was asked for.
		await expect(page.getByRole('region', { name: 'Needs attention' })).toHaveCount(0);
		await page.getByLabel('Tag', { exact: true }).selectOption('role=web');
		await expect(tiles).toHaveCount(2);
		await page.getByLabel('Tag', { exact: true }).selectOption('');
		await page.getByLabel('Search').fill('staging');
		await expect(tiles).toHaveCount(1);
		await page.getByLabel('Search').fill('');

		await page.getByRole('button', { name: 'Table' }).click();
		await expect(page.getByRole('table')).toBeVisible();
		await expect(page.getByRole('row')).toHaveCount(4);
		await page.screenshot({ path: 'test-results/fleet-table.png', fullPage: true });
		results = await new AxeBuilder({ page }).analyze();
		expect(results.violations).toEqual([]);
		await expectNoSideScroll(page);

		await page.reload();
		await expect(page.getByRole('table')).toBeVisible();
	});

	// V1.1-15: a filter survives a reload and can be shared, like in the logs.
	test('keeps the filters in the URL', async ({ page }) => {
		await mockApi(page, fleetApi);
		await page.goto('/fleet');
		const tiles = page.getByRole('article');
		await expect(tiles).toHaveCount(3);

		const search = page.getByLabel('Search');
		await search.pressSequentially('web-0');
		await expect(tiles).toHaveCount(2);
		await expect(search).toHaveValue('web-0');
		await expect(search).toBeFocused();
		await expect(page).toHaveURL(/\/fleet\?q=web-0$/);
		await page.getByLabel('Tag', { exact: true }).selectOption('env=prod');
		await expect(page).toHaveURL(/\/fleet\?q=web-0&tag=env%3Dprod$/);
		await page.reload();
		await expect(tiles).toHaveCount(1);
		await expect(search).toHaveValue('web-0');

		// The way back to the whole fleet: its link in the navigation.
		await page.getByRole('link', { name: 'Fleet', exact: true }).first().click();
		await expect(page).toHaveURL(/\/fleet$/);
		await expect(tiles).toHaveCount(3);
		await expect(search).toHaveValue('');

		// A state nobody knows (an edited link) filters nothing.
		await page.goto('/fleet?status=evil');
		await expect(tiles).toHaveCount(3);
	});

	// V1-27: an open alert raises its node, a handled one doesn't; the count is in the navigation.
	test('raises a node by its open alerts', async ({ page }) => {
		const alert = (nodeId: string, extra: object = {}) => ({
			key: { ruleId: 'security.ssh.bruteforce', nodeId, dimension: '' },
			state: 'ALERT_STATE_CRITICAL',
			ruleName: { de: 'SSH-Brute-Force', en: 'SSH brute force' },
			...extra
		});
		await mockApi(page, {
			...fleetApi,
			'AlertService/ListAlerts': () => ({
				json: { alerts: [alert(nodes[0].nodeId), alert(nodes[1].nodeId, { muted: true })] }
			})
		});
		await page.goto('/fleet');

		await expect(page.getByRole('article').filter({ hasText: 'web-01' })).toContainText('Critical');
		const attention = page.getByRole('region', { name: 'Needs attention' }).getByRole('article');
		await expect(attention.filter({ hasText: 'web-01' })).toContainText('SSH brute force');
		// web-02 is critical by its CPU; its muted alert is no reason.
		await expect(attention.filter({ hasText: 'web-02' })).not.toContainText('SSH brute force');
		await expect(page.getByRole('link', { name: 'Open alerts: 1' })).toBeVisible();
		await expect(page.getByRole('link', { name: /^Alerts\s*1\s+open alerts$/ })).toBeVisible();
		expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
		await expectNoSideScroll(page);

		// The table names the reason next to the state.
		await page.getByRole('button', { name: 'Table' }).click();
		await expect(page.getByRole('row').filter({ hasText: 'web-01' })).toContainText(
			/Critical\s*SSH brute force/
		);
	});

	// V1.1-16: after a rollout every new node has the same finding; the situation says it once.
	test('names a finding many nodes share and leads to its alerts', async ({ page }) => {
		const alerts = nodes.map((n) => ({
			key: { ruleId: 'security.enrollment.token_used', nodeId: n.nodeId, dimension: '' },
			state: 'ALERT_STATE_WARNING',
			ruleName: { de: 'Enrollment-Token benutzt', en: 'Enrollment token used' },
			hostname: n.hostname,
			groupId: n.groupId,
			groupName: n.groupName
		}));
		await mockApi(page, {
			...fleetApi,
			'AlertSilenceService/ListSilences': () => ({ json: {} }),
			'AlertRuleService/ListAlertRules': () => ({ json: {} }),
			'AlertService/ListAlerts': () => ({ json: { alerts } })
		});
		await page.goto('/fleet');
		await page.getByRole('link', { name: 'Enrollment token used: 3 nodes' }).click();
		await expect(page).toHaveURL(/\/alerts\?q=Enrollment\+token\+used$/);
		await expect(page.getByRole('article')).toHaveCount(3);
	});

	test('explains the empty fleet', async ({ page }) => {
		await mockApi(page, {
			...installed(true),
			'FleetService/GetFleetSummary': () => ({ json: { total: 0 } })
		});
		await page.goto('/fleet');

		await expect(page.getByRole('heading', { name: 'No nodes yet' })).toBeVisible();
	});

	test('leads to the login when the session ended', async ({ page }) => {
		await mockApi(page, {
			...installed(true),
			'FleetService/GetFleetSummary': () => unauthenticated
		});
		await page.goto('/fleet');

		await expect(page).toHaveURL('/login?reason=expired');
		await expect(page.getByRole('status')).toHaveText(
			'Your session has expired. Please sign in again.'
		);
	});
});
