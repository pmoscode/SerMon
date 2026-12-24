import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { adminApi } from '#lib/api/admin.js';
import { Code } from '#lib/api/client.js';
import {
	GetLogSettingsResponseSchema,
	LogSeverity
} from '#lib/api/gen/sermon/web/v1/log_settings_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { rpcError } from '#lib/test/fakes.js';
import GroupLogSettings from './GroupLogSettings.svelte';

const web = '0193f5a0-0000-7000-8000-0000000000aa';
const db = '0193f5a0-0000-7000-8000-0000000000ab';
const hostile = '<img src=x onerror=alert(1)> rule 1: look-around \u202Enot supported';

function settings(viewersSeeLogs = true) {
	return create(GetLogSettingsResponseSchema, {
		version: 5n,
		viewersSeeLogs,
		groups: [
			{
				groupId: web,
				groupName: 'web',
				custom: true,
				settings: {
					enabled: true,
					minSeverity: LogSeverity.WARNING,
					excludeUnits: ['cron.service'],
					files: [{ pattern: '/var/log/nginx/*.log', multilineStart: '' }]
				}
			},
			{ groupId: db, groupName: 'db', settings: { enabled: false } }
		],
		redactionRules: [{ pattern: 'customer-\\d{6}' }],
		nodes: [
			{
				nodeId: 'n1',
				hostname: 'web-01',
				groupId: web,
				appliedVersion: 5n,
				reportedAt: timestampFromMs(Date.now() - 60_000)
			},
			{ nodeId: 'n2', hostname: 'web-02', groupId: web, appliedVersion: 4n, logsVetoed: true },
			{ nodeId: 'n3', hostname: 'db-01', groupId: db, appliedVersion: 3n, error: hostile },
			{ nodeId: 'n4', hostname: 'db-02', groupId: db }
		]
	});
}

describe('GroupLogSettings', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => vi.restoreAllMocks());

	it('shows the settings of the group and the state of its nodes only', async () => {
		vi.spyOn(adminApi.logSettings, 'getLogSettings').mockResolvedValue(settings());
		render(GroupLogSettings, { group: web });
		await expect
			.element(page.getByText('Warning and above · 1 units excluded · 1 file patterns'))
			.toBeVisible();
		await expect.element(page.getByRole('table')).toMatchTextContent(/web-01.*web-02/);
		expect(document.body.textContent).not.toContain('db-01');
		// What applies to the whole organization is on its own page.
		expect(document.body.textContent).not.toContain('Hide from viewers');
	});

	it('edits a group and refuses what the agent would not take', async () => {
		vi.spyOn(adminApi.logSettings, 'getLogSettings').mockResolvedValue(settings());
		const save = vi
			.spyOn(adminApi.logSettings, 'setGroupLogSettings')
			.mockResolvedValue({} as never);
		render(GroupLogSettings, { group: web });
		await page.getByRole('button', { name: 'Edit the settings of web' }).click();
		await page.getByRole('button', { name: 'Add a pattern' }).click();
		await page.getByLabelText('Pattern 2', { exact: true }).fill('/var/log/[ab].log');
		await page.getByRole('button', { name: 'Save', exact: true }).click();
		await expect.element(page.getByText(/Only \* and \? are wildcards/)).toBeVisible();
		expect(save).not.toHaveBeenCalled();

		await page.getByLabelText('Pattern 2', { exact: true }).fill('/srv/app/logs/*.log');
		await page.getByLabelText('Start of an entry in pattern 2').fill('^\\d{4}-');
		await page.getByLabelText('Excluded units').fill('cron.service\nsnapd.service');
		await page.getByLabelText('Minimum severity').selectOptions('Error and above');
		await page.getByRole('button', { name: 'Save', exact: true }).click();
		await vi.waitFor(() => expect(save).toHaveBeenCalled());
		expect(save.mock.calls[0][0]).toEqual({
			groupId: web,
			settings: {
				enabled: true,
				minSeverity: LogSeverity.ERROR,
				excludeUnits: ['cron.service', 'snapd.service'],
				files: [
					{ pattern: '/var/log/nginx/*.log', multilineStart: '' },
					{ pattern: '/srv/app/logs/*.log', multilineStart: '^\\d{4}-' }
				]
			}
		});
	});

	it('goes back to the default settings', async () => {
		vi.spyOn(adminApi.logSettings, 'getLogSettings').mockResolvedValue(settings());
		const reset = vi
			.spyOn(adminApi.logSettings, 'resetGroupLogSettings')
			.mockResolvedValue({} as never);
		render(GroupLogSettings, { group: web });
		await page.getByRole('button', { name: 'Reset web to the default' }).click();
		await vi.waitFor(() => expect(reset).toHaveBeenCalledWith({ groupId: web }));
	});

	it('says so without the right to manage logs', async () => {
		vi.spyOn(adminApi.logSettings, 'getLogSettings').mockRejectedValue(
			rpcError(Code.PermissionDenied)
		);
		render(GroupLogSettings, { group: web });
		await expect.element(page.getByRole('alert')).toBeVisible();
	});
});
