<script lang="ts">
	import { timestampDate } from '@bufbuild/protobuf/wkt';
	import Pencil from '@lucide/svelte/icons/pencil';
	import type { Node } from '#lib/api/gen/sermon/web/v1/node_pb.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { formatTimestamp } from '#lib/format/format.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { windowSummary } from '#lib/node/windows.js';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	/**
	 * The node's online windows (V1.1-02, ADR 0048): shown to everyone who sees the node, set by
	 * admins of its group with a step-up (the form loads on demand). A node with windows comes
	 * online in each of them; it gets no "node offline", but an alert for a missed window.
	 */
	let { node, onchange }: { node: Node; onchange: () => void } = $props();

	const allowed = $derived.by(() => {
		const groups = sessionState.current?.scheduleGroupIds ?? [];
		return groups.includes('*') || groups.includes(node.groupId);
	});
	const next = $derived(
		node.nextWindowTime
			? formatTimestamp(timestampDate(node.nextWindowTime).getTime() / 1000, localeState.current)
			: ''
	);

	let editing = $state(false);

	function done(saved: boolean) {
		editing = false;
		if (saved) onchange();
	}
</script>

<section
	class={['flex min-w-0 flex-col gap-2', editing && 'sm:col-span-2']}
	aria-labelledby="online-windows-title"
>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h2
			id="online-windows-title"
			class="flex items-center gap-1 text-xs font-medium tracking-wide text-muted-foreground uppercase"
		>
			{m.online_windows_title()}
			<HelpTip topic="concepts/online-windows" />
		</h2>
		{#if allowed && !editing}
			<Button variant="outline" size="sm" onclick={() => (editing = true)}>
				<Pencil aria-hidden="true" />
				{m.online_windows_edit()}
			</Button>
		{/if}
	</div>
	{#if !editing}
		<div class="flex flex-wrap items-center gap-2 text-sm">
			{#if node.onlineWindows.length === 0}
				<span class="text-sm text-muted-foreground">{m.online_windows_none()}</span>
			{:else}
				<ul class="flex flex-col text-sm" aria-label={m.online_windows_title()}>
					{#each node.onlineWindows as w, i (i)}<li>{windowSummary(w)}</li>{/each}
				</ul>
				{#if next}
					<span class="text-xs text-muted-foreground">{m.online_windows_next({ time: next })}</span>
				{/if}
			{/if}
		</div>
	{/if}
	{#if editing}
		{#await import('./NodeOnlineWindowsForm.svelte')}
			<p role="status" class="text-sm text-muted-foreground">{m.loading()}</p>
		{:then { default: NodeOnlineWindowsForm }}
			<NodeOnlineWindowsForm {node} ondone={done} />
		{/await}
	{/if}
</section>
