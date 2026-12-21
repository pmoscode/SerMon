import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { adminApi } from '#lib/api/admin.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import SecurityPolicyPanel from './SecurityPolicyPanel.svelte';

describe('SecurityPolicyPanel', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => vi.restoreAllMocks());

	it('says that it loads until the policy is there (V1.1-10)', async () => {
		let answer: (required: boolean) => void = () => {};
		vi.spyOn(adminApi.securityPolicy, 'getSecurityPolicy').mockReturnValue(
			new Promise(
				(resolve) => (answer = (required) => resolve({ secondFactorRequired: required } as never))
			) as never
		);
		render(SecurityPolicyPanel);
		await expect.element(page.getByRole('status')).toHaveTextContent('Loading …');

		answer(true);
		await expect.element(page.getByRole('status')).not.toHaveTextContent('Loading …');
		await expect.element(page.getByRole('button', { name: 'Make it optional' })).toBeVisible();
	});
});
