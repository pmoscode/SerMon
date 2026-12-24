import AxeBuilder from '@axe-core/playwright';
import { installed, mockApi, session } from './api';
import { expect, expectNoSideScroll, test } from './fixtures';

const nodeId = '0193f5a0-0000-7000-8000-000000000001';
const now = Date.now();
const node = {
	id: nodeId,
	hostname: 'web-01',
	groupId: 'g1',
	groupName: 'web',
	osId: 'debian',
	osVersion: '13',
	kernelRelease: '6.12.0',
	architecture: 'amd64',
	cpuCount: 4,
	memoryBytes: String(8 * 1024 ** 3),
	agentVersion: '0.1.0',
	enrolledAt: new Date(now - 7 * 86400_000).toISOString(),
	lastSeenAt: new Date(now - 5000).toISOString(),
	online: true,
	figures: {
		cpuBusyRatio: 0.35,
		memoryUsedRatio: 0.62,
		filesystemMaxUsedRatio: 0.91,
		loadPerCpu: 0.4,
		uptimeSeconds: 200000
	}
};

function series(labels: Record<string, string>, base: number) {
	const points = Array.from({ length: 60 }, (_, i) => ({
		time: new Date(now - (60 - i) * 60_000).toISOString(),
		avg: base * (1 + 0.2 * Math.sin(i / 5)),
		min: base,
		max: base
	}));
	return { nodeId, labels, points };
}

const nodeApi = {
	...installed(true),
	'NodeService/GetNode': (body: unknown) =>
		(body as { nodeId: string }).nodeId === nodeId
			? { json: { node } }
			: { status: 404, json: { code: 'not_found', message: 'not found' } },
	'NodeService/ListFilesystems': () => ({
		json: {
			filesystems: [
				{
					mountpoint: '/',
					sizeBytes: '107374182400',
					usedBytes: '97000000000',
					availBytes: '10000000000',
					usedRatio: 0.91,
					inodesTotal: '6000000',
					inodesUsed: '1200000',
					fullAt: new Date(now + 3 * 86400_000).toISOString()
				},
				{
					mountpoint: '/boot',
					sizeBytes: '1000000000',
					usedBytes: '200000000',
					availBytes: '800000000',
					usedRatio: 0.2,
					readonly: true,
					inodesTotal: '65000',
					inodesUsed: '300'
				}
			]
		}
	}),
	// M4-25: the CPU user mode was anomalous for 10 minutes; the node learns (day 3).
	'AnomalyService/GetNodeAnomalies': () => ({
		json: {
			learningSince: new Date(now - 2.5 * 86400_000).toISOString(),
			learningDay: 3,
			series: [
				{
					metric: 'sermon_cpu_utilization_ratio',
					labels: { mode: 'user' },
					maxScore: 9,
					intervals: [
						{
							from: new Date(now - 1800_000).toISOString(),
							to: new Date(now - 1200_000).toISOString()
						}
					]
				}
			]
		}
	}),
	'MetricsService/QueryMetrics': (body: unknown) => {
		const metric = (body as { selector: { metric: string } }).selector.metric;
		if (metric === 'sermon_cpu_utilization_ratio')
			return {
				json: {
					series: [
						series({ mode: 'user' }, 250000),
						series({ mode: 'system' }, 80000),
						series({ mode: 'idle' }, 600000)
					]
				}
			};
		if (metric.startsWith('sermon_load'))
			return { json: { series: [series({ period: '1m' }, 0.4), series({ period: '15m' }, 0.3)] } };
		return { json: { series: [series({}, 1000)] } };
	}
};

test.describe('node detail (mocked API)', () => {
	test('shows facts, file systems and synced charts', async ({ page }) => {
		await mockApi(page, nodeApi);
		await page.goto(`/nodes/${nodeId}`);

		await expect(page.getByRole('heading', { level: 1, name: 'web-01' })).toBeVisible();
		await expect(page.getByText(/debian\s+13\s+·\s+amd64\s+·\s+Contact/)).toBeVisible();
		// V1-27: the overview first – findings and four charts; the details fold out.
		await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		// The fullest file system is at 91 %: a finding, with the way to its tab.
		const findings = page.getByRole('region', { name: 'Findings' });
		await expect(findings).toContainText(/Disk\s*91\s?%/);
		await expect(page.getByRole('figure', { name: 'Network' })).toBeVisible();
		await page.screenshot({ path: 'test-results/node-overview.png', fullPage: true });
		expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
		await expectNoSideScroll(page);
		// V1.1-17: the name, the figures and the areas leave room for the content.
		const areas = await page.getByRole('tablist').boundingBox();
		expect(areas!.y).toBeLessThan(330);
		// V1.1-13: on a phone the areas wrap inside their bar, nothing covers the second line.
		await page.setViewportSize({ width: 390, height: 844 });
		const bar = await page.getByRole('tablist').boundingBox();
		const last = await page.getByRole('tab', { name: 'Manage' }).boundingBox();
		expect(last!.y + last!.height).toBeLessThanOrEqual(bar!.y + bar!.height);
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.getByRole('button', { name: 'System details' }).click();
		await expect(page.getByText('6.12.0', { exact: true })).toBeVisible();

		await findings.getByRole('button', { name: 'Details' }).click();
		await expect(page.getByRole('tab', { name: 'Disks' })).toHaveAttribute('aria-selected', 'true');
		await page.getByRole('tab', { name: 'CPU', exact: true }).click();
		await expect(page.getByRole('figure', { name: 'CPU by mode' })).toBeVisible();
		await expect(page.getByRole('figure', { name: 'CPU by mode' }).locator('canvas')).toBeVisible();
		await expect(page.getByRole('tabpanel').getByText(/^user: minimum/)).toBeAttached();
		await expect(page.getByRole('tabpanel').getByText(/^idle: minimum/)).toHaveCount(0);
		// The anomaly band of the CPU chart and the learning phase (M4-25); the load chart has none.
		await expect(page.getByText('still learning (day 3/7)')).toBeVisible();
		await expect(
			page.getByRole('figure', { name: 'CPU by mode' }).getByText('unusual', { exact: true })
		).toBeVisible();
		await expect(
			page.getByRole('figure', { name: 'Load per CPU' }).getByText('unusual', { exact: true })
		).toHaveCount(0);
		await page.screenshot({ path: 'test-results/node-cpu.png', fullPage: true });
		let results = await new AxeBuilder({ page }).analyze();
		expect(results.violations).toEqual([]);
		await expectNoSideScroll(page);

		await page.getByRole('tab', { name: 'Disks' }).click();
		const fs = page.getByRole('table');
		await expect(fs.getByRole('row')).toHaveCount(3);
		await expect(fs).toContainText('full in 3 days');
		await expect(fs).toContainText('read-only');
		await page.screenshot({ path: 'test-results/node-disk.png', fullPage: true });
		results = await new AxeBuilder({ page }).analyze();
		expect(results.violations).toEqual([]);
		await expectNoSideScroll(page);

		await page.getByRole('tab', { name: 'Network' }).click();
		// V1.1-13: the tab is in the URL; replaced, so "back" leaves the node and not each tab.
		await expect(page).toHaveURL(new RegExp(`/nodes/${nodeId}\\?tab=network$`));
		await page.getByLabel('Show in bit/s').check();
		await expect(page.getByRole('figure', { name: 'Throughput' })).toBeVisible();
	});

	// M2-23: a locked node says so at the top; the identity tab loads on demand and offers the
	// actions to an operator of its group.
	// The host chose its name: the heading and the title show it as text, controls visible (M4-27).
	test('shows a hostile host name as text', async ({ page }) => {
		const hostile = '<img src=x onerror=alert(1)>\u202Elacol';
		await mockApi(page, {
			...nodeApi,
			'NodeService/GetNode': () => ({ json: { node: { ...node, hostname: hostile } } })
		});
		await page.goto(`/nodes/${nodeId}`);
		await expect(page.getByRole('heading', { level: 1 })).toContainText('<img src=x');
		await expect(page.getByRole('heading', { level: 1 })).toContainText('⟨U+202E⟩');
		expect(await page.locator('img[src="x"]').count()).toBe(0);
		await expect(page).toHaveTitle(/⟨U\+202E⟩/);
	});

	// M2-31: the notice on the source of security events loads only for a node that needs it.
	test('says when a node sends no or unverified security events', async ({ page }) => {
		const source = { value: 'SECURITY_SOURCE_NONE' };
		await mockApi(page, {
			...nodeApi,
			'NodeService/GetNode': () => ({ json: { node: { ...node, securitySource: source.value } } })
		});
		await page.goto(`/nodes/${nodeId}`);
		await expect(page.getByRole('status').filter({ hasText: 'No security events' })).toBeVisible();

		source.value = 'SECURITY_SOURCE_FILE_UNVERIFIED';
		await page.reload();
		await expect(
			page.getByRole('status').filter({ hasText: 'from a log file and are not verified' })
		).toBeVisible();

		source.value = 'SECURITY_SOURCE_JOURNAL';
		await page.reload();
		await expect(page.getByRole('heading', { level: 1 })).toContainText('web-01');
		await expect(page.getByText('No security events')).toHaveCount(0);
		await expect(page.getByText('are not verified')).toHaveCount(0);
	});

	test('shows a lock and the identity tab', async ({ page }) => {
		await mockApi(page, {
			...nodeApi,
			'AuthService/GetSession': () => ({
				json: { session: { ...session, nodeIdentityGroupIds: ['*'] } }
			}),
			'NodeService/GetNode': () => ({
				json: {
					node: {
						...node,
						lockedAt: new Date(Date.now() - 600_000).toISOString(),
						lockReason: 'second session from 192.0.2.66',
						lastIp: '192.0.2.10'
					}
				}
			})
		});
		await page.goto(`/nodes/${nodeId}`);
		// In the header and, with the way to it, among the findings of the overview (V1-27).
		await expect(page.getByText('Locked (see Manage)', { exact: true })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Findings' })).toContainText(
			'Locked (see Manage)'
		);
		await page.getByRole('tab', { name: 'Manage' }).click();
		await expect(page.getByRole('tab', { name: 'Manage' })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await expect(page.getByRole('tab', { name: 'CPU' })).toHaveAttribute('aria-selected', 'false');
		await expect(page.getByRole('tab', { name: 'Manage' })).toHaveAttribute('data-state', 'active');
		await expect(page.getByText('second session from 192.0.2.66', { exact: false })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible();
		await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
		await page.screenshot({ path: 'test-results/node-identity.png', fullPage: true });
		const results = await new AxeBuilder({ page }).analyze();
		expect(results.violations).toEqual([]);
		await expectNoSideScroll(page);
	});

	// M5-29: an admin deletes a node from the identity tab with its host name; the node then shows
	// the deadline at the top and as deactivated.
	test('deletes a node after typing its host name', async ({ page }) => {
		const due = new Date(Date.now() + 7 * 86400_000).toISOString();
		let deleted: unknown;
		await mockApi(page, {
			...nodeApi,
			'AuthService/GetSession': () => ({
				json: { session: { ...session, nodeIdentityGroupIds: ['*'], lifecycleGroupIds: ['*'] } }
			}),
			'NodeService/GetNode': () => ({
				json: {
					node: deleted
						? {
								...node,
								online: false,
								deactivatedAt: new Date().toISOString(),
								deletionDueAt: due
							}
						: node
				}
			}),
			'NodeService/DeleteNode': (body) => {
				deleted = body;
				return { json: { deletionDueAt: due } };
			}
		});
		await page.goto(`/nodes/${nodeId}?tab=identity`);
		await page.getByRole('tab', { name: 'Manage' }).click();
		await page.getByRole('button', { name: 'Delete …' }).click();
		const confirm = page.getByRole('button', { name: 'Delete node' });
		await expect(confirm).toBeDisabled();
		await page
			.getByRole('textbox', { name: 'Type the host name web-01 to confirm' })
			.fill('web-01');
		await page.evaluate(() =>
			Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))
		);
		expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
		await expectNoSideScroll(page);
		await confirm.click();
		await expect(page.getByText(/The node will be deleted on/)).toBeVisible();
		expect(deleted).toEqual({ nodeId, confirmHostname: 'web-01' });
		await expect(page.getByText(/^Deleted on /)).toBeVisible();
		await expect(page.getByText('Deactivated', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Cancel deletion' })).toBeVisible();
	});

	// V1-26: an admin of both groups moves the node into another group from the identity tab; the
	// node then shows its new group (axe with the warning open).
	test('moves a node into another group', async ({ page }) => {
		let moved: unknown;
		await mockApi(page, {
			...nodeApi,
			'AuthService/GetSession': () => ({
				json: { session: { ...session, moveGroupIds: ['*'] } }
			}),
			'AccessService/ListNodeGroups': () => ({
				json: {
					groups: [
						{ id: 'g1', name: 'web' },
						{ id: 'g2', name: 'db' }
					]
				}
			}),
			'NodeService/GetNode': () => ({
				json: { node: moved ? { ...node, groupId: 'g2', groupName: 'db' } : node }
			}),
			'NodeService/MoveNode': (body) => {
				moved = body;
				return { json: {} };
			}
		});
		await page.goto(`/nodes/${nodeId}?tab=identity`);
		await page.getByRole('tab', { name: 'Manage' }).click();
		await page.getByRole('button', { name: 'Move to another group …' }).click();
		await expect(page.getByRole('combobox', { name: 'New group' })).toHaveValue('g2');
		await expect(page.getByText(/only the members of the new group see the node/)).toBeVisible();
		await page.evaluate(() =>
			Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))
		);
		expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
		await expectNoSideScroll(page);
		await page.getByRole('button', { name: 'Move node' }).click();
		await expect(page.getByText('Moved to db.')).toBeVisible();
		expect(moved).toEqual({ nodeId, groupId: 'g2' });
		await expect(
			page.getByRole('region', { name: 'Group' }).getByText('db', { exact: true })
		).toBeVisible();
	});

	// M2-29: tags under the name; an admin of the group edits them under "Manage" (axe in edit mode).
	test('shows the tags and lets an admin edit them', async ({ page }) => {
		let sent: unknown;
		await mockApi(page, {
			...nodeApi,
			'AuthService/GetSession': () => ({ json: { session: { ...session, tagGroupIds: ['g1'] } } }),
			'NodeService/GetNode': () => ({
				json: { node: { ...node, tags: { env: 'prod', role: 'web' } } }
			}),
			'NodeService/SetNodeTags': (body) => {
				sent = body;
				return { json: {} };
			}
		});
		await page.goto(`/nodes/${nodeId}`);
		await expect(page.getByRole('list', { name: 'Tags' })).toContainText('env=prod');
		await page.getByRole('tab', { name: 'Manage' }).click();
		await page.getByRole('button', { name: 'Edit tags' }).click();
		await expect(page.getByLabel('New tags')).toHaveValue('env=prod, role=web');
		await page.screenshot({ path: 'test-results/node-tags.png', fullPage: true });
		const results = await new AxeBuilder({ page }).analyze();
		expect(results.violations).toEqual([]);
		await expectNoSideScroll(page);
		await page.getByLabel('New tags').fill('env=prod, role=db');
		await page.getByRole('button', { name: 'Save' }).click();
		await expect.poll(() => sent).toEqual({ nodeId, tags: { env: 'prod', role: 'db' } });
	});

	// V1.1-02: the next online window under the name; an admin of the group edits them (axe in edit mode).
	test('shows the online windows and lets an admin edit them', async ({ page }) => {
		let sent: unknown;
		await mockApi(page, {
			...nodeApi,
			'AuthService/GetSession': () => ({
				json: { session: { ...session, scheduleGroupIds: ['g1'] } }
			}),
			'NodeService/GetNode': () => ({
				json: {
					node: {
						...node,
						online: false,
						scheduledOff: true,
						onlineWindows: [
							{
								days: ['WEEKDAY_SATURDAY'],
								startMinute: 60,
								durationMinutes: 240,
								timeZone: 'UTC'
							}
						],
						nextWindowTime: '2026-12-19T01:00:00Z'
					}
				}
			}),
			'NodeService/SetNodeOnlineWindows': (body) => {
				sent = body;
				return { json: {} };
			}
		});
		await page.goto(`/nodes/${nodeId}`);
		await expect(page.getByText('Off as planned').first()).toBeVisible();
		await expect(page.getByText(/^Next window: /)).toBeVisible();
		await page.getByRole('tab', { name: 'Manage' }).click();
		await expect(page.getByRole('list', { name: 'Online windows' })).toContainText(
			'Saturday from 01:00 for 4 h (UTC)'
		);
		await page.getByRole('button', { name: 'Edit online windows' }).click();
		await expect(page.getByRole('group', { name: 'Window 1' })).toBeVisible();
		const results = await new AxeBuilder({ page }).analyze();
		expect(results.violations).toEqual([]);
		await expectNoSideScroll(page);
		await page.getByRole('group', { name: 'Window 1' }).getByLabel('Sunday').check();
		await page.getByRole('button', { name: 'Save' }).click();
		await expect
			.poll(() => sent)
			.toEqual({
				nodeId,
				windows: [
					{
						days: ['WEEKDAY_SATURDAY', 'WEEKDAY_SUNDAY'],
						startMinute: 60,
						durationMinutes: 240,
						timeZone: 'UTC'
					}
				]
			});
	});

	test.describe('foreign nodes', () => {
		test.use({ expectedHttpErrors: [401, 404] });

		test('say so', async ({ page }) => {
			await mockApi(page, nodeApi);
			await page.goto('/nodes/0193f5a0-0000-7000-8000-0000000000ff');

			await expect(page.getByRole('heading', { name: 'Node not found' })).toBeVisible();
		});
	});
});
