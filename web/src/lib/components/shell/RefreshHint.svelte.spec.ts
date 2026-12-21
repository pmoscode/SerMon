import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import RefreshHint from './RefreshHint.svelte';

describe('RefreshHint', () => {
	beforeEach(() => {
		switchLocale('en');
		vi.useFakeTimers();
	});
	afterEach(() => vi.useRealTimers());

	it('appears only when the background load takes longer than 250 ms', async () => {
		await render(RefreshHint, { active: true });

		await vi.advanceTimersByTimeAsync(200);
		expect(page.getByRole('status').query()).toBeNull();
		await vi.advanceTimersByTimeAsync(50);
		await expect.element(page.getByRole('status')).toHaveTextContent('Updating …');
	});

	it('goes away when the load is done', async () => {
		const hint = await render(RefreshHint, { active: true });
		await vi.advanceTimersByTimeAsync(250);
		await expect.element(page.getByRole('status')).toBeInTheDocument();

		await hint.rerender({ active: false });
		await expect.element(page.getByRole('status')).not.toBeInTheDocument();
	});

	it('shows nothing while no load runs', async () => {
		await render(RefreshHint, { active: false });

		await vi.advanceTimersByTimeAsync(1000);
		expect(page.getByRole('status').query()).toBeNull();
	});
});
