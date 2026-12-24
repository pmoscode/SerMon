<script lang="ts">
	import type { Status } from '#lib/fleet/status.js';
	import { m } from '#lib/paraglide/messages.js';
	import StatusBadge from './StatusBadge.svelte';

	/** Key figures of the fleet; each status is a filter button. */
	let {
		total,
		counts,
		active,
		onSelect
	}: {
		total: number;
		counts: Record<Status, number>;
		active: Status | '';
		onSelect: (s: Status | '') => void;
	} = $props();

	// Nodes off as planned (V1.1-02) and deactivated nodes (M5-29) only when there are any.
	const order = $derived<Status[]>([
		'critical',
		'warning',
		'offline',
		'ok',
		...(counts.scheduled > 0 ? (['scheduled'] as const) : []),
		...(counts.deactivated > 0 ? (['deactivated'] as const) : [])
	]);
	const button =
		'flex min-w-16 flex-col items-start rounded-md border border-transparent px-3 py-1.5 text-left hover:bg-muted aria-pressed:border-primary/40 aria-pressed:bg-accent aria-pressed:text-accent-foreground';
</script>

<div
	role="group"
	aria-label={m.fleet_summary()}
	class="flex flex-wrap gap-1 rounded-lg border bg-background p-1"
>
	<button type="button" class={button} aria-pressed={active === ''} onclick={() => onSelect('')}>
		<span class="text-xl font-semibold tabular-nums">{total}</span>
		<span class="text-xs text-muted-foreground">{m.fleet_total()}</span>
	</button>
	{#each order as status (status)}
		<button
			type="button"
			class={button}
			aria-pressed={active === status}
			onclick={() => onSelect(active === status ? '' : status)}
		>
			<span class="text-xl font-semibold tabular-nums">{counts[status]}</span>
			<StatusBadge {status} />
		</button>
	{/each}
</div>
