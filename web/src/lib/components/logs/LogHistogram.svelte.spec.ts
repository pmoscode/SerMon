import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { LogSeverity } from '#lib/api/gen/sermon/web/v1/log_settings_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { pointer } from '#lib/test/pointer.js';
import LogHistogram from './LogHistogram.svelte';

const from = Date.UTC(2026, 11, 21, 10, 0);
const minute = 60_000;
// Ten one-minute bars; a count at t covers (t − 1 min, t].
const data = {
	step: minute,
	range: { from, to: from + 10 * minute },
	series: [
		{ severity: LogSeverity.ERROR, points: [{ at: from + 2 * minute, count: 3 }] },
		{ severity: LogSeverity.INFO, points: [{ at: from + 2 * minute, count: 5 }] }
	]
};

describe('LogHistogram hover (V1.1-11)', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => vi.restoreAllMocks());

	it('shows the range and the counts of the bar under the pointer', async () => {
		render(LogHistogram, { data, onZoom: vi.fn() });
		const area = page.getByTestId('log-histogram').element().parentElement!;

		pointer(area, 'pointermove', 0.15);
		const tip = page.getByTestId('chart-tip');
		await expect.element(tip).toMatchTextContent(/Error and worse\s*3/);
		await expect.element(tip).toMatchTextContent(/Notice and info\s*5/);
		expect(tip.element().textContent).not.toContain('Warning');

		pointer(area, 'pointerleave', 0.15);
		await expect.element(tip).not.toBeInTheDocument();
	});

	it('shows nothing over an empty bar and while dragging to zoom', async () => {
		render(LogHistogram, { data, onZoom: vi.fn() });
		const area = page.getByTestId('log-histogram').element().parentElement!;

		pointer(area, 'pointermove', 0.55);
		expect(page.getByTestId('chart-tip').query()).toBeNull();

		pointer(area, 'pointerdown', 0.1);
		pointer(area, 'pointermove', 0.15);
		expect(page.getByTestId('chart-tip').query()).toBeNull();
	});
});
