import { describe, expect, it } from 'vitest';
import { barAt, nearestIndex } from './hover.js';

const bars = [
	{ start: 0, end: 10 },
	{ start: 10, end: 20 },
	// a gap without data from 20 to 30
	{ start: 30, end: 40 }
];

describe('barAt', () => {
	it('finds the bar whose bucket holds the time', () => {
		expect(barAt(bars, 0)).toBe(bars[0]);
		expect(barAt(bars, 9.9)).toBe(bars[0]);
		expect(barAt(bars, 10)).toBe(bars[1]);
		expect(barAt(bars, 35)).toBe(bars[2]);
	});

	it('finds nothing in a gap and outside the bars', () => {
		expect(barAt(bars, 25)).toBeUndefined();
		expect(barAt(bars, -1)).toBeUndefined();
		expect(barAt(bars, 40)).toBeUndefined();
		expect(barAt([], 5)).toBeUndefined();
	});
});

describe('nearestIndex', () => {
	it('maps a share of the width to the nearest of evenly spaced points', () => {
		expect(nearestIndex(0, 5)).toBe(0);
		expect(nearestIndex(0.12, 5)).toBe(0);
		expect(nearestIndex(0.13, 5)).toBe(1);
		expect(nearestIndex(1, 5)).toBe(4);
	});

	it('stays within the points', () => {
		expect(nearestIndex(-0.5, 5)).toBe(0);
		expect(nearestIndex(1.5, 5)).toBe(4);
		expect(nearestIndex(0.5, 1)).toBe(0);
		expect(nearestIndex(0.5, 0)).toBeUndefined();
	});
});
