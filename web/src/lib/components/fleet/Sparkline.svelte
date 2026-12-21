<script lang="ts">
	import ChartTip from '#lib/charts/ChartTip.svelte';
	import { nearestIndex } from '#lib/charts/hover.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';

	/**
	 * A trend as a line (values 0..1), as wide as its container; the parent names the value. With
	 * the time and the formatted value of each point it shows them for the point under the pointer
	 * (V1.1-11), otherwise it is decoration.
	 */
	let {
		values,
		height = 28,
		times,
		texts,
		name = '',
		daily = false
	}: {
		values: number[];
		height?: number;
		/** The time of each point in ms. */
		times?: number[];
		/** The value of each point as text, e.g. "42 %". */
		texts?: string[];
		/** What the values are, the label in the tooltip. */
		name?: string;
		/** One point per day: the tooltip names the date without a time. */
		daily?: boolean;
	} = $props();

	const points = $derived(
		values.length < 2
			? ''
			: values
					.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(1 - v).toFixed(3)}`)
					.join(' ')
	);
	const hoverable = $derived(
		times?.length === values.length && texts?.length === values.length && values.length > 1
	);

	let width = $state(0);
	let hover = $state<{ x: number; y: number; index: number } | undefined>(undefined);

	function move(event: PointerEvent) {
		if (!hoverable) return;
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const index = nearestIndex((event.clientX - rect.left) / rect.width, values.length);
		if (index === undefined) return;
		hover = { x: event.clientX - rect.left, y: event.clientY - rect.top, index };
	}

	const dateTime = (ms: number) =>
		new Intl.DateTimeFormat(
			localeState.current,
			daily ? { dateStyle: 'medium' } : { dateStyle: 'short', timeStyle: 'short' }
		).format(ms);
</script>

{#if points}
	<div
		class="relative"
		data-testid="sparkline"
		bind:clientWidth={width}
		onpointermove={move}
		onpointerleave={() => (hover = undefined)}
		aria-hidden="true"
	>
		<svg
			class="block w-full text-chart-1"
			{height}
			viewBox="0 -0.05 100 1.1"
			preserveAspectRatio="none"
		>
			<polyline
				{points}
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linejoin="round"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
		{#if hover && hoverable}
			<div
				class="pointer-events-none absolute inset-y-0 w-px bg-foreground/40"
				style:left="{(hover.index / (values.length - 1)) * 100}%"
			></div>
			<ChartTip
				x={hover.x}
				y={hover.y}
				{width}
				title={dateTime(times![hover.index])}
				rows={[{ label: name, value: texts![hover.index] }]}
			/>
		{/if}
	</div>
{/if}
