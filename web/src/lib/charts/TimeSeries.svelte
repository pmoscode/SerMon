<script lang="ts">
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import uPlot from 'uplot';
	import 'uplot/dist/uPlot.min.css';
	import { untrack, type Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { formatValue, type Unit } from '#lib/format/format.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { timeRange } from '#lib/stores/timerange.svelte.js';
	import { isDark, themeState } from '#lib/theme/theme.svelte.js';
	import type { Band } from '#lib/anomalies/band.js';
	import { align, seriesStyle, summarize, yRange, ySplits, type ChartSeries } from './data.js';

	interface Props {
		/** Visible title, also the accessible name of the chart. */
		title: string;
		unit: Unit;
		series: ChartSeries[];
		height?: number;
		/** Show byte rates as bit/s. */
		bits?: boolean;
		loading?: boolean;
		/** Data that is shown is being replaced: marked after a moment, the chart stays (V1.1-04). */
		refreshing?: boolean;
		/** A message when loading failed. */
		error?: string;
		/** Next to the title, e.g. a HelpTip. */
		actions?: Snippet;
		/** Anomalous stretches (M4-25): marked in the chart, named next to the title. */
		bands?: Band[];
		/** The top of the y axis at least, so charts side by side share one scale (M5-28). */
		yMax?: number;
		/** The title only for screen readers (a dashboard widget shows it above, M5-25). */
		quietTitle?: boolean;
	}

	let {
		title,
		unit,
		series,
		height = 200,
		bits = false,
		loading = false,
		refreshing = false,
		error = '',
		actions,
		bands = [],
		yMax,
		quietTitle = false
	}: Props = $props();

	/** A refresh shorter than this (ms) shows nothing: the live range refreshes often and fast. */
	const REFRESH_DELAY = 250;

	/** All charts with this key share the crosshair. */
	const SYNC_KEY = 'sermon-time';
	const id = $props.id();

	let container = $state<HTMLDivElement>();
	let width = $state(0);
	let chart = $state<uPlot>();
	/** Labels of the lines switched off in the legend; kept across reloads of the data. */
	const hidden = new SvelteSet<string>();
	/** The point under the mouse pointer of this chart (not of a synced one) for the tooltip. */
	let hover = $state<{ idx: number; x: number; y: number } | null>(null);
	let pointerInside = false;
	/** The refresh is marked: it took longer than REFRESH_DELAY. */
	let refreshShown = $state(false);

	$effect(() => {
		if (!refreshing || loading) return;
		const timer = setTimeout(() => (refreshShown = true), REFRESH_DELAY);
		return () => {
			clearTimeout(timer);
			refreshShown = false;
		};
	});

	const data = $derived(align(series));
	const summaries = $derived(summarize(series, timeRange.range));
	const dark = $derived(isDark(themeState.current, themeState.systemDark));
	const labels = $derived(series.map((s) => s.label).join('\u0000'));
	const empty = $derived(!loading && !error && summaries.length === 0);
	const styles = $derived(series.map((_, i) => seriesStyle(i)));
	/** About one tick per 30 px of plot height (the x axis takes about 50 px). */
	const ticks = $derived(Math.max(2, Math.floor((height - 50) / 30)));
	const scaleOptions = $derived({ bits, ticks });

	/** Time and values at the pointer, largest first, of the lines shown. */
	const tooltip = $derived.by(() => {
		if (!hover) return null;
		const at = hover.idx;
		const time = data[0][at];
		if (time === undefined) return null;
		const rows = series
			.map((s, i) => ({ label: s.label, style: styles[i], value: data[i + 1]?.[at] ?? null }))
			.filter((r) => r.value !== null && !hidden.has(r.label))
			.sort((a, b) => b.value! - a.value!);
		return rows.length === 0 ? null : { time: time * 1000, rows };
	});

	const format = (value: number) => formatValue(unit, value, localeState.current, { bits });
	const dateTime = (ms: number) =>
		new Intl.DateTimeFormat(localeState.current, { dateStyle: 'short', timeStyle: 'short' }).format(
			ms
		);

	// What the draw hook paints; set by the effect below, which redraws.
	let painted: Band[] = [];

	/** Marks the anomalous stretches: a light area over the plot and a strip along its top. */
	function paintBands(u: uPlot) {
		if (painted.length === 0) return;
		const ctx = u.ctx;
		const { top, height: h } = u.bbox;
		ctx.save();
		ctx.fillStyle = token('--destructive');
		for (const b of painted) {
			const x0 = Math.max(u.bbox.left, u.valToPos(b.from / 1000, 'x', true));
			const x1 = Math.min(u.bbox.left + u.bbox.width, u.valToPos(b.to / 1000, 'x', true));
			if (x1 <= x0) continue;
			ctx.globalAlpha = 0.12;
			ctx.fillRect(x0, top, x1 - x0, h);
			ctx.globalAlpha = 0.9;
			ctx.fillRect(x0, top, x1 - x0, 3 * devicePixelRatio);
		}
		ctx.restore();
	}

	function toggle(i: number) {
		const label = series[i].label;
		if (hidden.has(label)) hidden.delete(label);
		else hidden.add(label);
		chart?.setSeries(i + 1, { show: !hidden.has(label) });
	}

	/** Highlights one line (null: all), e.g. while its legend entry is hovered or focused. */
	function highlight(i: number | null) {
		chart?.setSeries(i === null ? null : i + 1, { focus: true });
	}

	function track(u: uPlot) {
		const { idx, left, top } = u.cursor;
		if (!pointerInside || idx == null || left == null || top == null || left < 0) {
			hover = null;
			return;
		}
		hover = { idx, x: u.over.offsetLeft + left, y: u.over.offsetTop + top };
	}

	function token(name: string): string {
		return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	}

	function timeAxis(splits: number[]): string[] {
		const span = timeRange.range.to - timeRange.range.from;
		const options: Intl.DateTimeFormatOptions =
			span > 2 * 86400_000
				? { day: '2-digit', month: '2-digit' }
				: { hour: '2-digit', minute: '2-digit' };
		const formatter = new Intl.DateTimeFormat(localeState.current, options);
		return splits.map((s) => formatter.format(s * 1000));
	}

	function options(chartWidth: number): uPlot.Options {
		const text = token('--muted-foreground');
		const grid = token('--border');
		const axis = {
			stroke: text,
			grid: { stroke: grid, width: 1 },
			ticks: { stroke: grid, width: 1 }
		};
		const range = timeRange.range;
		return {
			width: chartWidth,
			height,
			scales: {
				x: { time: true, min: range.from / 1000, max: range.to / 1000 },
				y: { range: (_u, min, max) => yRange(unit, min, max, { ...scaleOptions, shared: yMax }) }
			},
			axes: [
				{ ...axis, values: (_u, splits) => timeAxis(splits) },
				{
					...axis,
					// Wide enough for the longest label (e.g. durations), about 7 px per character.
					size: (_u, values) =>
						Math.max(48, 16 + 7 * Math.max(0, ...(values ?? []).map((v) => String(v).length))),
					values: (_u, splits) => splits.map(format),
					splits: (_u, _axis, min, max) => ySplits(unit, min, max, scaleOptions)
				}
			],
			series: [
				{ value: (_u, v) => (v == null ? '–' : dateTime(v * 1000)) },
				...series.map((s, i) => ({
					label: s.label,
					show: !hidden.has(s.label),
					stroke: token(styles[i].color),
					dash: styles[i].dash,
					width: 1.5
				}))
			],
			// Own legend and tooltip below; the line under the pointer stands out.
			legend: { show: false },
			focus: { alpha: 0.25 },
			cursor: {
				sync: { key: SYNC_KEY },
				focus: { prox: 24 },
				drag: { x: true, y: false, setScale: false },
				bind: {
					dblclick: () => () => {
						timeRange.reset();
						return null;
					}
				}
			},
			hooks: {
				draw: [paintBands],
				setCursor: [track],
				setSelect: [
					(u) => {
						if (u.select.width < 2) return;
						const from = u.posToVal(u.select.left, 'x') * 1000;
						const to = u.posToVal(u.select.left + u.select.width, 'x') * 1000;
						u.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
						timeRange.zoom(from, to);
					}
				]
			}
		};
	}

	// (Re)create the chart when its look changes: theme, language, unit, height or the set of series.
	$effect(() => {
		void [dark, localeState.current, unit, bits, labels, ticks];
		if (!container) return;
		const target = container;
		const u = untrack(() => new uPlot(options(width || target.clientWidth || 600), data, target));
		chart = u;
		// The tooltip belongs to the chart under the pointer, not to the ones synced with it.
		const enter = () => (pointerInside = true);
		const leave = () => {
			pointerInside = false;
			hover = null;
		};
		u.over.addEventListener('pointerenter', enter);
		u.over.addEventListener('pointerleave', leave);
		return () => {
			leave();
			u.destroy();
			chart = undefined;
		};
	});

	$effect(() => {
		chart?.setData(data, false);
	});

	$effect(() => {
		painted = bands;
		chart?.redraw(false, false);
	});

	$effect(() => {
		const { from, to } = timeRange.range;
		// Setting the x scale ranges y again, also when only the shared maximum changed.
		void yMax;
		chart?.setScale('x', { min: from / 1000, max: to / 1000 });
	});

	$effect(() => {
		if (chart && width > 0) chart.setSize({ width, height });
	});
</script>

<figure
	class="flex flex-col gap-2"
	aria-labelledby="{id}-title"
	aria-busy={loading || refreshing ? 'true' : undefined}
>
	<figcaption class={quietTitle ? 'sr-only' : 'flex items-center gap-1 text-sm font-medium'}>
		<span id="{id}-title">{title}</span>
		{@render actions?.()}
		{#if bands.length > 0}
			<span class="inline-flex items-center gap-1 text-xs font-normal text-destructive">
				<TriangleAlert class="size-3.5" aria-hidden="true" />
				{m.chart_unusual()}
			</span>
		{/if}
	</figcaption>
	<!--
		The canvas has a fixed width: without contain-inline-size it would hold the column open and
		the chart could grow, but never shrink with the window (V1.1-13).
	-->
	<div class="relative contain-inline-size" bind:clientWidth={width}>
		<div bind:this={container} aria-hidden="true" class="sermon-chart"></div>
		{#if tooltip && hover}
			<div
				aria-hidden="true"
				class="pointer-events-none absolute z-10 max-w-80 rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
				style:top="{Math.max(0, hover.y - 8)}px"
				style:left={hover.x < width / 2 ? `${hover.x + 12}px` : undefined}
				style:right={hover.x < width / 2 ? undefined : `${width - hover.x + 12}px`}
			>
				<p class="mb-0.5 text-muted-foreground">{dateTime(tooltip.time)}</p>
				<ul>
					{#each tooltip.rows.slice(0, 12) as row (row.label)}
						<li class="flex items-center gap-1.5">
							{@render swatch(row.style)}
							<span class="truncate">{row.label}</span>
							<span class="ml-auto pl-2 tabular-nums">{format(row.value!)}</span>
						</li>
					{/each}
					{#if tooltip.rows.length > 12}
						<li class="text-muted-foreground">
							{m.chart_more_lines({ count: tooltip.rows.length - 12 })}
						</li>
					{/if}
				</ul>
			</div>
		{/if}
		{#if refreshShown}
			<div
				data-refreshing
				role="status"
				class="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden rounded-full bg-primary/20"
			>
				<div class="h-full w-full animate-pulse bg-primary motion-reduce:animate-none"></div>
				<span class="sr-only">{m.chart_refreshing()}</span>
			</div>
		{/if}
		{#if loading}
			<p
				role="status"
				class="absolute inset-0 grid place-items-center bg-background/60 text-sm text-muted-foreground"
			>
				{m.loading()}
			</p>
		{:else if error}
			<p
				role="alert"
				class="absolute inset-0 grid place-items-center bg-background/60 text-sm text-destructive"
			>
				{error}
			</p>
		{:else if empty}
			<p class="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
				{m.chart_empty()}
			</p>
		{/if}
	</div>
	{#if series.length > 1}
		<ul
			class="flex max-h-[3.75rem] flex-wrap gap-x-3 gap-y-0.5 overflow-y-auto text-xs"
			aria-label={m.chart_legend()}
		>
			{#each series as s, i (s.label)}
				<li>
					<button
						type="button"
						class="inline-flex items-center gap-1.5 rounded-sm px-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none aria-[pressed=false]:opacity-50"
						aria-pressed={!hidden.has(s.label)}
						onclick={() => toggle(i)}
						onpointerenter={() => highlight(i)}
						onpointerleave={() => highlight(null)}
						onfocus={() => highlight(i)}
						onblur={() => highlight(null)}
					>
						{@render swatch(styles[i])}
						<span class={hidden.has(s.label) ? 'line-through' : ''}>{s.label}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	<div class="sr-only">
		<p>
			{m.chart_range({ from: dateTime(timeRange.range.from), to: dateTime(timeRange.range.to) })}
		</p>
		{#if bands.length > 0}
			<p>
				{m.chart_unusual_at({
					stretches: bands.map((b) => `${dateTime(b.from)} – ${dateTime(b.to)}`).join(', ')
				})}
			</p>
		{/if}
		<ul>
			{#each summaries as s (s.label)}
				<li>
					{m.chart_summary({
						label: s.label,
						min: format(s.min),
						max: format(s.max),
						last: format(s.last)
					})}
				</li>
			{/each}
		</ul>
	</div>
</figure>

{#snippet swatch(style: { color: string; dash: number[] })}
	<svg width="16" height="6" aria-hidden="true" class="shrink-0">
		<line
			x1="0"
			y1="3"
			x2="16"
			y2="3"
			style:stroke="var({style.color})"
			stroke-width="2"
			stroke-dasharray={style.dash.join(' ') || undefined}
		/>
	</svg>
{/snippet}

<style>
	.sermon-chart :global(.u-select) {
		background: color-mix(in oklch, var(--primary) 15%, transparent);
	}
</style>
