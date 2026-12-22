import { create } from '@bufbuild/protobuf';
import { createRawSnippet } from 'svelte';
import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { NodeSchema } from '#lib/api/gen/sermon/web/v1/node_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import NodeFacts from './NodeFacts.svelte';

const node = create(NodeSchema, { nodeId: 'n1', hostname: 'web-01', online: false });
const tags = createRawSnippet(() => ({
	render: () =>
		'<div><section aria-label="Tags"></section><section aria-label="Windows"></section></div>'
}));

describe('NodeFacts', () => {
	beforeEach(() => switchLocale('en'));

	it('sets tags and online windows apart from the system details (V1.1-12)', async () => {
		await render(NodeFacts, { node, now: new Date(), tags });
		const settings = page.getByTestId('node-settings');
		await expect.element(settings.getByRole('region', { name: 'Tags' })).toBeInTheDocument();
		const toggle = page.getByRole('button', { name: 'System details' });
		await expect.element(toggle).toBeVisible();
		expect(settings.element().contains(toggle.element())).toBe(false);
		await toggle.click();
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
	});
});
