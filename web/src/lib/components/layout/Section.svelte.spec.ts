import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import Section from './Section.svelte';

const body = createRawSnippet(() => ({ render: () => '<p>body text</p>' }));
const actions = createRawSnippet(() => ({ render: () => '<button type="button">Act</button>' }));

describe('Section (V1.1-12)', () => {
	it('is a region named by its heading, with actions and content', async () => {
		render(Section, { title: 'Packages', children: body, actions });
		const region = page.getByRole('region', { name: 'Packages' });
		await expect.element(region).toBeVisible();
		await expect
			.element(region.getByRole('heading', { level: 2, name: 'Packages' }))
			.toBeInTheDocument();
		await expect.element(region.getByRole('button', { name: 'Act' })).toBeInTheDocument();
		await expect.element(region.getByText('body text')).toBeInTheDocument();
	});

	it('takes a heading level and a description', async () => {
		render(Section, { title: 'Agent', level: 3, description: 'What runs', children: body });
		await expect
			.element(page.getByRole('heading', { level: 3, name: 'Agent' }))
			.toBeInTheDocument();
		await expect.element(page.getByText('What runs')).toBeInTheDocument();
	});

	it('is a named group, no landmark, when its content is one already', async () => {
		render(Section, { title: 'Lines', landmark: false, children: body });
		await expect.element(page.getByRole('group', { name: 'Lines' })).toBeInTheDocument();
		expect(page.getByRole('region', { name: 'Lines' }).query()).toBeNull();
	});

	it('draws a card, or a divided group when plain', async () => {
		const { container } = await render(Section, { title: 'Card', children: body });
		expect(container.querySelector('[data-variant]')?.className).toMatch(/border/);
		expect(container.querySelector('[data-variant]')?.getAttribute('data-variant')).toBe('card');
		const plain = await render(Section, { title: 'Plain', variant: 'plain', children: body });
		expect(plain.container.querySelector('[data-variant]')?.getAttribute('data-variant')).toBe(
			'plain'
		);
	});
});
