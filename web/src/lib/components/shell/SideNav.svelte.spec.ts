import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { sessionState } from '#lib/stores/session.svelte.js';
import { fakeSession } from '#lib/test/fakes.js';
import SideNav from './SideNav.svelte';

describe('SideNav', () => {
	beforeEach(() => {
		switchLocale('en');
		sessionState.status = 'authenticated';
	});
	afterEach(() => {
		sessionState.status = 'unknown';
		sessionState.current = undefined;
	});

	it('groups the pages and shows the open alerts as a count with words', async () => {
		sessionState.current = { ...fakeSession('Alpha'), orgAdmin: false, superadmin: false };
		render(SideNav, { badges: { alerts: 3 } });

		const nav = page.getByRole('navigation', { name: 'Main navigation' });
		await expect.element(nav).toBeVisible();
		await expect
			.element(page.getByRole('list', { name: 'Monitor' }))
			.toMatchTextContent(/Fleet.*Alerts/);
		await expect.element(page.getByRole('list', { name: 'Analyze' })).toBeVisible();
		await expect.element(page.getByRole('list', { name: 'Events' })).toBeVisible();
		expect(page.getByRole('list', { name: 'Manage' }).elements()).toHaveLength(0);
		await expect
			.element(page.getByRole('link', { name: /^Alerts\s*3\s+open alerts$/ }))
			.toHaveAttribute('href', '/alerts');
	});

	it('adds the administration for admins', async () => {
		sessionState.current = { ...fakeSession('Alpha'), orgAdmin: true, superadmin: true };
		render(SideNav);

		await expect
			.element(page.getByRole('list', { name: 'Manage' }))
			.toMatchTextContent(/Notifications.*Organization.*Organizations/);
	});
});
