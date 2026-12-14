import { create } from '@bufbuild/protobuf';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import {
	ChannelFieldKind,
	ChannelTypeSchema,
	NotificationChannelSchema
} from '#lib/api/gen/sermon/web/v1/notification_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import ChannelForm from './ChannelForm.svelte';

const ntfy = create(ChannelTypeSchema, {
	type: 'ntfy',
	fields: [
		{ name: 'server', kind: ChannelFieldKind.URL, required: true, maxLength: 2048 },
		{ name: 'topic', kind: ChannelFieldKind.TEXT, secret: true, required: true, maxLength: 64 },
		{ name: 'token', kind: ChannelFieldKind.TEXT, secret: true, maxLength: 256 }
	]
});
/** Another type with a secret named topic: only ntfy's is explained and drawn. */
const other = create(ChannelTypeSchema, {
	type: 'other',
	fields: [
		{ name: 'topic', kind: ChannelFieldKind.TEXT, secret: true, required: true, maxLength: 64 }
	]
});

function form(
	types = [ntfy],
	channel?: ReturnType<typeof create<typeof NotificationChannelSchema>>
) {
	const onSubmit = vi.fn();
	render(ChannelForm, { types, channel, busy: false, onSubmit, onCancel: () => {} });
	return onSubmit;
}

const topicInput = () => page.getByLabelText('Topic', { exact: true });

describe('ChannelForm', () => {
	beforeEach(() => switchLocale('en'));

	it('says at the topic of ntfy that it works like a password', async () => {
		form();
		await expect.element(page.getByText(/Whoever knows the topic reads the alerts/)).toBeVisible();
	});

	it('fills a random topic, shows it to copy and sends it as a secret', async () => {
		const onSubmit = form();
		await page.getByLabelText('Name').fill('Phone');
		await page.getByLabelText('Server').fill('https://ntfy.example');
		await page.getByRole('button', { name: 'Random topic' }).click();

		const input = topicInput().element() as HTMLInputElement;
		expect(input.value).toMatch(/^sermon-[A-Za-z0-9]{24}$/);
		expect(input.type).toBe('text');

		await page.getByRole('button', { name: 'Create channel' }).click();
		expect(onSubmit).toHaveBeenCalledOnce();
		const sent = onSubmit.mock.calls[0][0];
		expect(sent.secrets.topic).toBe(input.value);
		expect(sent.settings.topic).toBeUndefined();
	});

	it('shows a typed secret only on request', async () => {
		form();
		const input = topicInput().element() as HTMLInputElement;
		expect(input.type).toBe('password');
		await page.getByRole('button', { name: 'Show Topic' }).click();
		expect(input.type).toBe('text');
		await page.getByRole('button', { name: 'Hide Topic' }).click();
		expect(input.type).toBe('password');
	});

	it('never shows a stored secret, also not when shown', async () => {
		const stored = create(NotificationChannelSchema, {
			id: 'c1',
			type: 'ntfy',
			name: 'Ops',
			language: 'en',
			enabled: true,
			settings: { server: 'https://ntfy.example' },
			secretNames: ['topic']
		});
		form([ntfy], stored);
		await page.getByRole('button', { name: 'Show Topic' }).click();
		const input = topicInput().element() as HTMLInputElement;
		expect(input.value).toBe('');
		expect(input.placeholder).not.toBe('');
	});

	it('offers a random value only for the topic of ntfy', async () => {
		form([other]);
		await expect.element(topicInput()).toBeInTheDocument();
		expect(page.getByRole('button', { name: 'Random topic' }).query()).toBeNull();
		expect(page.getByText(/Whoever knows the topic/).query()).toBeNull();
	});
});
