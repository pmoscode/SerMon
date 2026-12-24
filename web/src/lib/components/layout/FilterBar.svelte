<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * The filters of a list (V1.1-12): the range above, the fields set off in a bar with the
	 * actions (search, reset) at its end.
	 */
	let {
		label,
		onsubmit,
		range,
		children,
		actions
	}: {
		label: string;
		onsubmit: (e: SubmitEvent) => void;
		range?: Snippet;
		children: Snippet;
		actions?: Snippet;
	} = $props();
</script>

<form class="flex flex-col gap-3" {onsubmit} aria-label={label}>
	{@render range?.()}
	<div data-slot="filter-fields" class="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4">
		{@render children()}
		{#if actions}
			<div class="flex flex-wrap gap-2 border-t pt-3">{@render actions()}</div>
		{/if}
	</div>
</form>
