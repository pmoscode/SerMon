import { createRawSnippet } from 'svelte';
import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import PageHeader from './PageHeader.svelte';

describe('PageHeader', () => {
	beforeEach(() => switchLocale('en'));

	it('names the page with its help and what stands beside it', async () => {
		const children = createRawSnippet(() => ({ render: () => '<p>98 % normal</p>' }));
		render(PageHeader, { title: 'Capacity', topic: 'pages/capacity', children });
		await expect
			.element(page.getByRole('heading', { level: 1, name: 'Capacity', exact: true }))
			.toBeVisible();
		await expect.element(page.getByRole('button')).toBeVisible();
		await expect.element(page.getByText('98 % normal')).toBeVisible();
	});
});
