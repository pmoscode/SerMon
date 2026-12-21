import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { NodeEventSeriesSchema } from '#lib/api/gen/sermon/web/v1/security_event_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { pointer } from '#lib/test/pointer.js';
import FailedLoginsChart from './FailedLoginsChart.svelte';

const web01 = '0193f5a0-0000-7000-8000-000000000001';
const db01 = '0193f5a0-0000-7000-8000-000000000002';
const from = Date.UTC(2026, 11, 21, 10, 0);
const step = 15 * 60_000;
const range = { from, to: from + 8 * step };
const series = [
	create(NodeEventSeriesSchema, {
		nodeId: web01,
		points: [{ at: timestampFromMs(from + step), count: 40n }]
	}),
	create(NodeEventSeriesSchema, {
		nodeId: db01,
		points: [{ at: timestampFromMs(from + step), count: 2n }]
	})
];
const names = new Map([
	[web01, 'web-01'],
	[db01, 'db-01']
]);

describe('FailedLoginsChart hover (V1.1-11)', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => vi.restoreAllMocks());

	it('shows the failed logins per node of the bar under the pointer', async () => {
		render(FailedLoginsChart, { series, step, range, names, onZoom: vi.fn() });
		const area = page.getByTestId('failed-logins-chart').element().parentElement!;

		pointer(area, 'pointermove', 1.5 / 8);
		const tip = page.getByTestId('chart-tip');
		await expect.element(tip).toMatchTextContent(/web-01\s*40.*db-01\s*2/);

		pointer(area, 'pointerleave', 1.5 / 8);
		await expect.element(tip).not.toBeInTheDocument();
	});

	it('shows nothing over an empty bar and while dragging to zoom', async () => {
		render(FailedLoginsChart, { series, step, range, names, onZoom: vi.fn() });
		const area = page.getByTestId('failed-logins-chart').element().parentElement!;

		pointer(area, 'pointermove', 5.5 / 8);
		expect(page.getByTestId('chart-tip').query()).toBeNull();
		pointer(area, 'pointerdown', 1.2 / 8);
		pointer(area, 'pointermove', 1.5 / 8);
		expect(page.getByTestId('chart-tip').query()).toBeNull();
	});
});
