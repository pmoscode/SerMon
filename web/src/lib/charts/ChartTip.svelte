<script lang="ts">
	/**
	 * The tooltip at the pointer of a chart (V1.1-11), styled like the one of `TimeSeries`: the time
	 * or range on top, then the values. It sits right of the pointer in the left half of the chart
	 * and left of it in the right half, so it never leaves the chart. Screen readers get the values
	 * from the chart's text summary; the tooltip is for the mouse only.
	 */
	let {
		x,
		y,
		width,
		title,
		rows
	}: {
		/** The pointer in px within the chart's container (which is `relative`). */
		x: number;
		y: number;
		/** The container's width in px. */
		width: number;
		title: string;
		/** `swatch`: the classes of a colour square, as in the legend. */
		rows: { label: string; value: string; swatch?: string }[];
	} = $props();

	const left = $derived(x < width / 2);
</script>

<div
	aria-hidden="true"
	data-testid="chart-tip"
	class="pointer-events-none absolute z-10 max-w-80 rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
	style:top="{Math.max(0, y - 8)}px"
	style:left={left ? `${x + 12}px` : undefined}
	style:right={left ? undefined : `${width - x + 12}px`}
>
	<p class="mb-0.5 whitespace-nowrap text-muted-foreground">{title}</p>
	<ul>
		{#each rows as row (row.label)}
			<li class="flex items-center gap-1.5">
				{#if row.swatch}<span class="size-2.5 shrink-0 rounded-sm {row.swatch}"></span>{/if}
				<span class="truncate">{row.label}</span>
				<span class="ml-auto pl-2 tabular-nums">{row.value}</span>
			</li>
		{/each}
	</ul>
</div>
