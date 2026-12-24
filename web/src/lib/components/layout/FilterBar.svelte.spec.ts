import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import FilterBar from './FilterBar.svelte';

const fields = createRawSnippet(() => ({
	render: () => '<label>Host <input name="host" /></label>'
}));
const actions = createRawSnippet(() => ({ render: () => '<button type="submit">Find</button>' }));
const range = createRawSnippet(() => ({ render: () => '<span>last hour</span>' }));

describe('FilterBar (V1.1-12)', () => {
	it('is a named form: range above, fields and actions in the bar, submit calls back', async () => {
		const onsubmit = vi.fn((e: SubmitEvent) => e.preventDefault());
		render(FilterBar, { label: 'Filters', onsubmit, range, children: fields, actions });
		const form = page.getByRole('form', { name: 'Filters' });
		await expect.element(form.getByText('last hour')).toBeInTheDocument();
		await expect.element(form.getByRole('textbox', { name: 'Host' })).toBeInTheDocument();
		await form.getByRole('button', { name: 'Find' }).click();
		expect(onsubmit).toHaveBeenCalledOnce();
		const bar = form.element().querySelector('[data-slot="filter-fields"]');
		expect(bar?.contains(form.getByRole('button', { name: 'Find' }).element())).toBe(true);
		expect(bar?.contains(form.getByText('last hour').element())).toBe(false);
	});
});
