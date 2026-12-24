<script lang="ts">
	import type { Snippet } from 'svelte';
	import HelpTip from '#lib/components/help/HelpTip.svelte';

	/**
	 * Head of a page (V1.1-14): its title with the help, then what belongs to the whole page (a
	 * status, the main action). One component, so every page starts at the same height.
	 */
	let { title, topic, children }: { title: string; topic?: string; children?: Snippet } = $props();
</script>

<div class="mb-6 flex flex-wrap items-center gap-2">
	<h1 class="text-2xl font-semibold tracking-tight">{title}</h1>
	{#if topic}<HelpTip {topic} />{/if}
	{@render children?.()}
</div>
