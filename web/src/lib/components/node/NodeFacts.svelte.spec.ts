import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { NodeSchema } from '#lib/api/gen/sermon/web/v1/node_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import NodeFacts from './NodeFacts.svelte';

const node = create(NodeSchema, { id: 'n1', hostname: 'web-01', online: false });

describe('NodeFacts', () => {
	beforeEach(() => switchLocale('en'));

	it('shows tags and the next online window, editing is in the tab "Manage" (V1.1-17)', async () => {
		const planned = create(NodeSchema, {
			...node,
			tags: { env: 'prod' },
			nextWindowTime: timestampFromMs(Date.UTC(2026, 11, 26, 1))
		});
		render(NodeFacts, { node: planned, now: new Date() });
		await expect.element(page.getByRole('list', { name: 'Tags' })).toHaveTextContent('env=prod');
		await expect.element(page.getByText(/^Next window: /)).toBeVisible();
		expect(page.getByRole('button', { name: /^Edit/ }).elements()).toHaveLength(0);
	});

	it('takes no room for what is not set', async () => {
		render(NodeFacts, { node, now: new Date() });
		await expect.element(page.getByRole('heading', { name: 'web-01' })).toBeVisible();
		expect(page.getByText(/No tags|Always runs|Next window/).elements()).toHaveLength(0);
	});

	it('folds the system details', async () => {
		render(NodeFacts, { node, now: new Date() });
		const toggle = page.getByRole('button', { name: 'System details' });
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
		await toggle.click();
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect.element(page.getByText('Kernel')).toBeVisible();
	});
});
