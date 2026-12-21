<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * Shows that a view loads again in the background (`AutoRefresh`, V1.1-10). Like the charts
	 * (V1.1-04) only after 250 ms, so the frequent quick refreshes don't flicker.
	 */
	let { active }: { active: boolean } = $props();

	const DELAY = 250;
	let shown = $state(false);

	$effect(() => {
		if (!active) return;
		const timer = setTimeout(() => (shown = true), DELAY);
		return () => {
			clearTimeout(timer);
			shown = false;
		};
	});
</script>

{#if shown}
	<span role="status" class="inline-flex items-center gap-1 text-xs text-muted-foreground">
		<LoaderCircle class="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
		{m.refreshing()}
	</span>
{/if}
