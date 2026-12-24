<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { timestampDate } from '@bufbuild/protobuf/wkt';
	import { resolve } from '$app/paths';
	import type { Attention } from '#lib/alerts/attention.js';
	import { ruleName } from '#lib/alerts/view.js';
	import { formatAgo, formatPercent } from '#lib/format/format.js';
	import type { Reason } from '#lib/fleet/status.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { displayText } from '#lib/logs/text.js';
	import { m } from '#lib/paraglide/messages.js';
	import StatusBadge from './StatusBadge.svelte';

	/**
	 * "Needs attention" (V1-27): the nodes with a problem, each with why – figures above the
	 * thresholds, offline since, open alerts – and one click to the node.
	 */
	let { items, now }: { items: Attention[]; now: Date } = $props();

	const locale = $derived(localeState.current);
	const figureLabel: Record<Reason, () => string> = {
		cpu: () => m.figure_cpu(),
		memory: () => m.figure_memory(),
		filesystem: () => m.figure_disk()
	};
	const SHOWN_ALERTS = 3;
	/** The worst first; the rest one click away. */
	const SHOWN = 5;
	let all = $state(false);
	const visible = $derived(all ? items : items.slice(0, SHOWN));
</script>

<section aria-labelledby="attention-title" class="flex flex-col gap-2">
	<h2 id="attention-title" class="text-sm font-semibold">
		{m.fleet_attention_title()}
		<span class="font-normal text-muted-foreground">({items.length})</span>
	</h2>
	<ul class="divide-y overflow-hidden rounded-lg border bg-card">
		{#each visible as a (a.node.nodeId)}
			{@const href = resolve('/(app)/nodes/[id]', { id: a.node.nodeId })}
			<li
				class="flex flex-wrap items-center gap-x-4 gap-y-1 border-l-4 px-4 py-2.5 data-[status=critical]:border-l-critical-solid data-[status=offline]:border-l-muted-foreground/40 data-[status=warning]:border-l-warning-solid"
				data-status={a.status}
				data-testid="fleet-attention"
			>
				<StatusBadge status={a.status} class="w-20 shrink-0" />
				<div class="flex min-w-40 flex-col">
					<a {href} class="font-medium hover:underline">{displayText(a.node.hostname)}</a>
					<span class="text-xs text-muted-foreground">{a.node.groupName}</span>
				</div>
				<ul
					class="flex flex-1 flex-wrap items-center gap-1.5 text-xs"
					aria-label={m.fleet_attention_why()}
				>
					{#if a.status === 'offline'}
						<li class="rounded-md bg-muted px-2 py-0.5">
							{a.node.lastSeenAt
								? m.node_last_seen({
										ago: formatAgo(timestampDate(a.node.lastSeenAt), now, locale)
									})
								: m.node_never_seen()}
						</li>
					{/if}
					{#each a.figures as f (f.figure)}
						<li class="rounded-md bg-muted px-2 py-0.5 font-mono tabular-nums">
							{figureLabel[f.figure]()}
							{formatPercent(f.value, locale)}
						</li>
					{/each}
					{#each a.alerts.slice(0, SHOWN_ALERTS) as alert, i (i)}
						<li class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5">
							<Bell class="size-3" aria-hidden="true" />
							<span class="sr-only">{m.fleet_attention_alert()}:</span>
							{ruleName(alert, locale)}
						</li>
					{/each}
					{#if a.alerts.length > SHOWN_ALERTS}
						<li class="text-muted-foreground">
							{m.fleet_attention_more_alerts({ count: a.alerts.length - SHOWN_ALERTS })}
						</li>
					{/if}
				</ul>
				<a
					{href}
					class="ml-auto inline-flex items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground"
					aria-label={m.fleet_attention_open({ host: displayText(a.node.hostname) })}
				>
					{m.fleet_attention_open_short()}
					<ChevronRight class="size-4" aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
	{#if items.length > SHOWN}
		<button
			type="button"
			class="self-start text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
			aria-expanded={all}
			onclick={() => (all = !all)}
		>
			{all ? m.fleet_attention_less() : m.fleet_attention_all({ count: items.length })}
		</button>
	{/if}
</section>
