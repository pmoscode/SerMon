import type { Unit } from '#lib/format/format.js';
import type { Range } from '#lib/stores/timerange.svelte.js';

/** One point of a chart series: time in ms since the epoch. */
export interface ChartPoint {
	time: number;
	value: number;
}

/** One line of a chart. */
export interface ChartSeries {
	label: string;
	points: ChartPoint[];
}

/** uPlot's columnar data: x in seconds, then one column per series with gaps as null. */
export type Aligned = [number[], ...(number | null)[][]];

/** Aligns series with different timestamps (several nodes) on one sorted x axis. */
export function align(series: ChartSeries[]): Aligned {
	const times = [...new Set(series.flatMap((s) => s.points.map((p) => p.time)))].sort(
		(a, b) => a - b
	);
	const index = new Map(times.map((t, i) => [t, i]));
	const columns = series.map((s) => {
		const column: (number | null)[] = new Array(times.length).fill(null);
		for (const p of s.points)
			column[index.get(p.time)!] = Number.isFinite(p.value) ? p.value : null;
		return column;
	});
	return [times.map((t) => t / 1000), ...columns];
}

/** Minimum, maximum and latest value of a series within the range. */
export interface Summary {
	label: string;
	min: number;
	max: number;
	last: number;
}

/** Summaries of the series within the range, for screen readers; series without points are left out. */
export function summarize(series: ChartSeries[], range: Range): Summary[] {
	const out: Summary[] = [];
	for (const s of series) {
		const values = s.points
			.filter((p) => p.time >= range.from && p.time < range.to && Number.isFinite(p.value))
			.sort((a, b) => a.time - b.time)
			.map((p) => p.value);
		if (values.length === 0) continue;
		out.push({
			label: s.label,
			min: Math.min(...values),
			max: Math.max(...values),
			last: values.at(-1)!
		});
	}
	return out;
}

/** Options of the y scale: a shared maximum (M5-28), bit/s display and the number of steps. */
export interface ScaleOptions {
	/** The top of the y axis at least, so charts side by side share one scale. */
	shared?: number;
	/** Byte rates are shown as bit/s: steps in powers of ten of the bits. */
	bits?: boolean;
	/** About how many steps fit on the axis; fewer on a low chart. */
	ticks?: number;
}

const DEFAULT_TICKS = 4;

/** The smallest round step at least `raw`: 2ⁿ for bytes, 1-2-2.5-5 · 10ⁿ else, whole for counts. */
function niceStep(unit: Unit, raw: number, bits = false): number {
	if (!(raw > 0)) return 1;
	if (unit === 'bytes_per_second' && bits) return niceStep('bits_per_second', raw * 8) / 8;
	if (unit === 'bytes' || unit === 'bytes_per_second') return 2 ** Math.ceil(Math.log2(raw));
	const whole = unit === 'count';
	const mantissas = whole ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
	const magnitude = 10 ** Math.floor(Math.log10(raw));
	const step = mantissas.map((m) => m * magnitude).find((s) => s >= raw * (1 - 1e-9))!;
	return whole ? Math.max(1, step) : step;
}

/** Rounds away floating point noise of a multiple of a step (0.1 · 3). */
function clean(value: number): number {
	return Number.parseFloat(value.toPrecision(12));
}

/**
 * Value range of the y axis: from zero (or below for negative data) up to the next round step
 * above the maximum, so the top has a label and peaks don't touch the edge. Flat or missing data
 * span one step instead of a meaningless sliver: 100 % for shares, 1 otherwise. A shared maximum
 * (charts side by side, M5-28) raises the top so they share one scale.
 */
export function yRange(
	unit: Unit,
	min: number | null,
	max: number | null,
	options: ScaleOptions = {}
): [number, number] {
	if (unit === 'boolean') return [0, 1];
	const { shared, bits, ticks = DEFAULT_TICKS } = options;
	let low = Math.min(0, min ?? 0);
	let high: number;
	if (shared !== undefined && shared > low) high = Math.max(shared, max ?? shared);
	else if (max !== null && min !== null && max > min) high = max;
	else if (unit === 'ratio_ppm') high = Math.max(1_000_000, max ?? 0);
	else high = (max ?? 0) + 1;
	const step = niceStep(unit, (high - low) / ticks, bits);
	low = clean(Math.floor(low / step) * step);
	high = clean(Math.ceil(high / step - 1e-9) * step);
	return [low, high];
}

/** The ticks of the y axis: every round step within the range; a boolean has "no" and "yes" only. */
export function ySplits(
	unit: Unit,
	min: number,
	max: number,
	options: Omit<ScaleOptions, 'shared'> = {}
): number[] {
	if (unit === 'boolean') return [0, 1];
	const { bits, ticks = DEFAULT_TICKS } = options;
	const step = niceStep(unit, (max - min) / ticks, bits);
	const out: number[] = [];
	for (let i = Math.ceil(min / step - 1e-9); i * step <= max * (1 + 1e-9) + 1e-12; i++)
		out.push(clean(i * step) || 0);
	return out;
}

/** Five colours, then the same with a dash per round, so up to 20 lines stay apart. */
const DASHES = [[], [6, 4], [2, 3], [8, 3, 2, 3]];

/** Colour (a CSS variable) and dash pattern of the i-th line of a chart. */
export function seriesStyle(i: number): { color: string; dash: number[] } {
	return { color: `--chart-${(i % 5) + 1}`, dash: DASHES[Math.floor(i / 5) % DASHES.length] };
}
