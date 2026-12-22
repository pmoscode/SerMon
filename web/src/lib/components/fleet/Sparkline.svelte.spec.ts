import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { pointer } from '#lib/test/pointer.js';
import Sparkline from './Sparkline.svelte';

const t0 = new Date(2026, 11, 21, 10, 0).getTime();
const props = {
	values: [0.1, 0.5, 0.9],
	times: [t0, t0 + 60_000, t0 + 120_000],
	texts: ['10 %', '50 %', '90 %'],
	name: 'CPU busy'
};

describe('Sparkline hover (V1.1-11)', () => {
	beforeEach(() => switchLocale('en'));

	it('shows time and value of the point nearest to the pointer', async () => {
		render(Sparkline, props);
		const area = page.getByTestId('sparkline').element();

		pointer(area, 'pointermove', 0.55);
		const tip = page.getByTestId('chart-tip');
		await expect.element(tip).toMatchTextContent(/10:01.*CPU busy\s*50 %/);

		pointer(area, 'pointermove', 0.95);
		await expect.element(tip).toMatchTextContent(/CPU busy\s*90 %/);

		pointer(area, 'pointerleave', 0.95);
		await expect.element(tip).not.toBeInTheDocument();
	});

	it('names only the day for daily values', async () => {
		render(Sparkline, { ...props, daily: true });
		pointer(page.getByTestId('sparkline').element(), 'pointermove', 0);

		await expect.element(page.getByTestId('chart-tip')).toMatchTextContent(/^Dec 21, 2026/);
		expect(page.getByTestId('chart-tip').element().textContent).not.toContain('10:00');
	});

	it('stays decoration without times and texts', async () => {
		render(Sparkline, { values: props.values });
		const area = page.getByTestId('sparkline').element();

		pointer(area, 'pointermove', 0.5);
		expect(page.getByTestId('chart-tip').query()).toBeNull();
	});
});
