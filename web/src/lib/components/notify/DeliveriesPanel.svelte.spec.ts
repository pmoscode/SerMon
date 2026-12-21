import { create } from '@bufbuild/protobuf';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { alertingApi } from '#lib/api/alerting.js';
import {
	DeliveryStatus,
	ListChannelsResponseSchema,
	ListDeliveriesResponseSchema
} from '#lib/api/gen/sermon/web/v1/notification_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import DeliveriesPanel from './DeliveriesPanel.svelte';

const channel = '0193f5a0-0000-7000-8000-0000000000e1';

const deliveries = (status: DeliveryStatus, error = '') =>
	create(ListDeliveriesResponseSchema, {
		deliveries: [{ id: 1n, channelId: channel, kind: 'firing', status, attempts: 1, error }]
	});

describe('DeliveriesPanel', () => {
	beforeEach(() => {
		switchLocale('en');
		vi.spyOn(alertingApi.channels, 'listChannels').mockResolvedValue(
			create(ListChannelsResponseSchema, { channels: [{ id: channel, name: 'ops mail' }] })
		);
	});
	afterEach(() => vi.restoreAllMocks());

	it('shows the outcome of a waiting delivery without reloading the page (V1.1-10)', async () => {
		const list = vi
			.spyOn(alertingApi.channels, 'listDeliveries')
			.mockResolvedValue(deliveries(DeliveryStatus.PENDING));
		render(DeliveriesPanel, { interval: () => 50 });
		const table = page.getByRole('table');
		await expect.element(table).toMatchTextContent(/pending \(1\)/);

		list.mockResolvedValue(deliveries(DeliveryStatus.FAILED, 'smtp.example: timeout'));
		await expect.element(table).toMatchTextContent(/failed \(1\)/);
		await expect.element(table.getByText('smtp.example: timeout')).toBeVisible();
	});

	it('keeps the shown log when a background refresh fails', async () => {
		const list = vi
			.spyOn(alertingApi.channels, 'listDeliveries')
			.mockResolvedValue(deliveries(DeliveryStatus.PENDING));
		render(DeliveriesPanel, { interval: () => 50 });
		await expect.element(page.getByRole('table')).toBeVisible();

		list.mockRejectedValue(new Error('offline'));
		await expect.poll(() => list.mock.calls.length).toBeGreaterThan(2);
		await expect.element(page.getByRole('table')).toMatchTextContent(/pending \(1\)/);
		expect(page.getByRole('alert').query()).toBeNull();
	});
});
