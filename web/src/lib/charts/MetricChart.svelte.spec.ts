import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { api } from '#lib/api/client.js';
import {
	QueryMetricsResponseSchema,
	type QueryMetricsResponse
} from '#lib/api/gen/sermon/web/v1/metrics_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { timeRange } from '#lib/stores/timerange.svelte.js';
import MetricChart from './MetricChart.svelte';

const node = '0193f5a0-0000-7000-8000-000000000001';
const now = Date.now();

function answer(): QueryMetricsResponse {
	return create(QueryMetricsResponseSchema, {
		series: [
			{
				nodeId: node,
				points: [10, 5].map((ago) => ({
					time: timestampFromMs(now - ago * 60_000),
					avg: 250_000
				}))
			}
		]
	});
}

describe('MetricChart', () => {
	beforeEach(() => {
		switchLocale('en');
		timeRange.setPreset('1h');
	});
	afterEach(async () => {
		// Still mounted: the reset loads again (in an effect, after a tick), still from the mock.
		timeRange.reset();
		await new Promise((r) => setTimeout(r, 0));
		vi.restoreAllMocks();
	});

	it('marks the chart while a new time range loads and ends with the newest answer', async () => {
		const pending: (() => void)[] = [];
		const query = vi.spyOn(api.metrics, 'queryMetrics').mockResolvedValue(answer());
		render(MetricChart, {
			nodeId: node,
			title: 'CPU busy',
			unit: 'ratio_ppm',
			queries: [{ metric: 'sermon_cpu_utilization_ratio' }]
		});
		await expect.element(page.getByRole('figure', { name: 'CPU busy' })).toBeInTheDocument();
		await vi.waitFor(() => expect(page.getByText('Loading …').query()).toBeNull());

		query.mockImplementation(() => new Promise((resolve) => pending.push(() => resolve(answer()))));
		timeRange.setPreset('6h');
		await vi.waitFor(() => expect(pending).toHaveLength(1));
		timeRange.setPreset('24h');
		await vi.waitFor(() => expect(pending).toHaveLength(2));
		await expect.element(page.getByText('Updating …')).toBeInTheDocument();
		expect(page.getByText('Loading …').query()).toBeNull();

		pending[0]();
		await new Promise((r) => setTimeout(r, 50));
		expect(page.getByText('Updating …').query()).not.toBeNull();
		pending[1]();
		await expect.element(page.getByText('Updating …')).not.toBeInTheDocument();
	});
});
