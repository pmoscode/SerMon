import { create } from '@bufbuild/protobuf';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { Weekday } from '#lib/api/gen/sermon/web/v1/silence_pb.js';
import {
	ListUpdatePoliciesResponseSchema,
	UpdateMode
} from '#lib/api/gen/sermon/web/v1/update_policy_pb.js';
import { updatesApi } from '#lib/api/updates.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import GroupUpdatePolicy from './GroupUpdatePolicy.svelte';

const policies = (mode: UpdateMode) =>
	create(ListUpdatePoliciesResponseSchema, {
		policies: [
			{ groupId: 'g2', groupName: 'db', spec: { mode: UpdateMode.ALL_AUTO } },
			{
				groupId: 'g1',
				groupName: 'web',
				isDefault: mode === UpdateMode.REPORT,
				spec: {
					mode,
					maxParallel: 1,
					healthCheckMinutes: 10,
					window:
						mode === UpdateMode.REPORT
							? undefined
							: {
									days: [Weekday.SUNDAY],
									startMinute: 180,
									durationMinutes: 120,
									timeZone: 'UTC'
								}
				}
			}
		]
	});

describe('GroupUpdatePolicy', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => vi.restoreAllMocks());

	it('shows what is stored after a reset, not what was in the form', async () => {
		vi.spyOn(updatesApi.policies, 'listUpdatePolicies')
			.mockResolvedValueOnce(policies(UpdateMode.SECURITY_AUTO))
			.mockResolvedValue(policies(UpdateMode.REPORT));
		vi.spyOn(updatesApi.policies, 'resetUpdatePolicy').mockResolvedValue({} as never);
		render(GroupUpdatePolicy, { group: 'g1' });
		await expect
			.element(page.getByRole('radio', { name: 'security updates automatically' }))
			.toBeChecked();
		await page.getByRole('button', { name: /^Reset/ }).click();
		await expect.element(page.getByRole('radio', { name: 'report only' })).toBeChecked();
		await expect.element(page.getByRole('checkbox', { name: 'Sunday' })).not.toBeChecked();
		await expect.element(page.getByText('Saved.')).toBeVisible();
	});

	it('offers to try again when the policy could not be read', async () => {
		vi.spyOn(updatesApi.policies, 'listUpdatePolicies')
			.mockRejectedValueOnce(new Error('down'))
			.mockResolvedValue(policies(UpdateMode.REPORT));
		render(GroupUpdatePolicy, { group: 'g1' });
		await expect.element(page.getByRole('alert')).toBeVisible();
		await page.getByRole('button', { name: 'Try again' }).click();
		await expect.element(page.getByRole('form', { name: 'Update policy of web' })).toBeVisible();
	});
});
