import { describe, expect, it } from 'vitest';
import { align, seriesStyle, summarize, yRange, ySplits } from './data.js';

describe('align', () => {
	it('puts series of different nodes on one time axis with gaps', () => {
		const aligned = align([
			{
				label: 'web-01',
				points: [
					{ time: 2000, value: 2 },
					{ time: 1000, value: 1 }
				]
			},
			{
				label: 'db-01',
				points: [
					{ time: 3000, value: 30 },
					{ time: 2000, value: Number.NaN }
				]
			}
		]);

		expect(aligned).toEqual([
			[1, 2, 3],
			[1, 2, null],
			[null, null, 30]
		]);
	});

	it('handles no series', () => {
		expect(align([])).toEqual([[]]);
	});
});

describe('summarize', () => {
	const series = [
		{
			label: 'a',
			points: [
				{ time: 1000, value: 5 },
				{ time: 3000, value: 1 },
				{ time: 2000, value: 9 }
			]
		},
		{ label: 'empty', points: [] }
	];

	it('reports min, max and the latest value within the range', () => {
		expect(summarize(series, { from: 0, to: 4000 })).toEqual([
			{ label: 'a', min: 1, max: 9, last: 1 }
		]);
		expect(summarize(series, { from: 0, to: 2000 })).toEqual([
			{ label: 'a', min: 5, max: 5, last: 5 }
		]);
		expect(summarize(series, { from: 5000, to: 6000 })).toEqual([]);
	});
});

describe('yRange', () => {
	it('starts at zero and ends on a round step above the data', () => {
		expect(yRange('bytes', 100, 500)).toEqual([0, 512]);
		expect(yRange('load', -0.5, 2)).toEqual([-1, 2]);
		expect(yRange('ratio_ppm', 0, 370_000)).toEqual([0, 400_000]);
	});

	// Byte values are labelled in steps of 1024: round binary steps instead of 977 KiB/s.
	it('steps byte values in powers of two, bits in powers of ten', () => {
		expect(yRange('bytes_per_second', 0, 1_000_000)).toEqual([0, 1_048_576]);
		expect(yRange('bytes_per_second', 0, 1_000_000, { bits: true })).toEqual([0, 1_000_000]);
	});

	it('uses fewer steps on a low chart', () => {
		expect(yRange('count', 0, 7, { ticks: 2 })).toEqual([0, 10]);
		expect(yRange('count', 0, 7)).toEqual([0, 8]);
	});

	it('spans one unit step for flat or missing data, 100 % for shares', () => {
		expect(yRange('ratio_ppm', null, null)).toEqual([0, 1_000_000]);
		expect(yRange('ratio_ppm', 0, 0)).toEqual([0, 1_000_000]);
		expect(yRange('ratio_ppm', 300_000, 300_000)).toEqual([0, 1_000_000]);
		expect(yRange('count', 3, 3)).toEqual([0, 4]);
		expect(yRange('count', 0, 0)).toEqual([0, 1]);
		expect(yRange('bytes', null, null)).toEqual([0, 1]);
	});

	// M5-32: up/down values (sermon_nginx_up) read "no" and "yes", nothing between or above.
	it('spans exactly no to yes for booleans, with a tick at each', () => {
		expect(yRange('boolean', 1, 1)).toEqual([0, 1]);
		expect(yRange('boolean', 0, 1)).toEqual([0, 1]);
		expect(yRange('boolean', null, null)).toEqual([0, 1]);
		expect(yRange('boolean', 1, 1, { shared: 1 })).toEqual([0, 1]);
		expect(ySplits('boolean', 0, 1)).toEqual([0, 1]);
	});

	// M5-28: side by side, every chart of a metric has the same scale.
	it('reaches up to a shared maximum of other charts', () => {
		expect(yRange('bytes', 100, 500, { shared: 2000 })).toEqual([0, 2048]);
		expect(yRange('bytes', 100, 500, { shared: 300 })).toEqual([0, 512]);
		expect(yRange('bytes', null, null, { shared: 2000 })).toEqual([0, 2048]);
		expect(yRange('ratio_ppm', 0, 0, { shared: 400_000 })).toEqual([0, 400_000]);
	});
});

describe('ySplits', () => {
	it('puts a tick on every round step, the top included', () => {
		expect(ySplits('bytes_per_second', 0, 1_048_576)).toEqual([
			0, 262_144, 524_288, 786_432, 1_048_576
		]);
		expect(ySplits('bytes_per_second', 0, 1_000_000, { bits: true })).toEqual([
			0, 250_000, 500_000, 750_000, 1_000_000
		]);
		expect(ySplits('ratio_ppm', 0, 400_000)).toEqual([0, 100_000, 200_000, 300_000, 400_000]);
		expect(ySplits('load', -1, 2)).toEqual([-1, 0, 1, 2]);
	});

	// Counts (OOM kills, processes) have no halves.
	it('steps counts in whole numbers', () => {
		expect(ySplits('count', 0, 1)).toEqual([0, 1]);
		expect(ySplits('count', 0, 4)).toEqual([0, 1, 2, 3, 4]);
		expect(ySplits('count', 0, 20, { ticks: 2 })).toEqual([0, 10, 20]);
	});
});

describe('seriesStyle', () => {
	it('repeats the five colours with a different dash each round', () => {
		expect(seriesStyle(0)).toEqual({ color: '--chart-1', dash: [] });
		expect(seriesStyle(4)).toEqual({ color: '--chart-5', dash: [] });
		expect(seriesStyle(5)).toEqual({ color: '--chart-1', dash: [6, 4] });
		expect(seriesStyle(11)).toEqual({ color: '--chart-2', dash: [2, 3] });
		expect(seriesStyle(20)).toEqual({ color: '--chart-1', dash: [] });
	});
});
