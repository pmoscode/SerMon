import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import '../../../../routes/layout.css';
import { Button } from './index.js';

const label = createRawSnippet(() => ({ render: () => '<span>Save</span>' }));
const withIcon = createRawSnippet(() => ({
	render: () => '<span><svg data-testid="icon" aria-hidden="true"></svg>Save</span>'
}));

describe('Button busy', () => {
	it('shows a spinner, is disabled and marked busy while its action runs', async () => {
		render(Button, { busy: true, children: label });

		const button = page.getByRole('button', { name: 'Save' });
		await expect.element(button).toBeDisabled();
		await expect.element(button).toHaveAttribute('aria-busy', 'true');
		expect(button.element().querySelector('[data-slot="spinner"]')).not.toBeNull();
	});

	it('has no spinner and no busy mark otherwise', async () => {
		render(Button, { children: label });

		const button = page.getByRole('button', { name: 'Save' });
		await expect.element(button).toBeEnabled();
		await expect.element(button).not.toHaveAttribute('aria-busy');
		expect(button.element().querySelector('[data-slot="spinner"]')).toBeNull();
	});

	it('stays disabled after the action when disabled is set as well', async () => {
		render(Button, { busy: false, disabled: true, children: label });

		await expect.element(page.getByRole('button', { name: 'Save' })).toBeDisabled();
	});

	it('marks a busy link as disabled and busy', async () => {
		render(Button, { href: '/x', busy: true, children: label });

		const link = page.getByRole('link', { name: 'Save' });
		await expect.element(link).toHaveAttribute('aria-disabled', 'true');
		await expect.element(link).toHaveAttribute('aria-busy', 'true');
	});

	it('is busy on its own while the promise of its click handler runs', async () => {
		let finish = () => {};
		const onclick = () => new Promise<void>((resolve) => (finish = resolve));
		render(Button, { onclick, children: label });

		const button = page.getByRole('button', { name: 'Save' });
		await button.click();
		await expect.element(button).toHaveAttribute('aria-busy', 'true');
		await expect.element(button).toBeDisabled();

		finish();
		await expect.element(button).not.toHaveAttribute('aria-busy');
		await expect.element(button).toBeEnabled();
	});

	it('ends the busy state when the promise of its click handler fails', async () => {
		let fail = () => {};
		const onclick = () => new Promise<void>((_, reject) => (fail = () => reject(new Error('x'))));
		render(Button, { onclick, children: label });

		const button = page.getByRole('button', { name: 'Save' });
		await button.click();
		await expect.element(button).toHaveAttribute('aria-busy', 'true');

		fail();
		await expect.element(button).not.toHaveAttribute('aria-busy');
	});

	it('is not busy for a click handler without a promise', async () => {
		let clicks = 0;
		render(Button, { onclick: () => void clicks++, children: label });

		const button = page.getByRole('button', { name: 'Save' });
		await button.click();
		expect(clicks).toBe(1);
		await expect.element(button).not.toHaveAttribute('aria-busy');
	});

	it('shows the spinner in place of its own icon', async () => {
		render(Button, { busy: true, children: withIcon });

		await expect.element(page.getByTestId('icon')).not.toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Save' })).toBeVisible();
	});
});
