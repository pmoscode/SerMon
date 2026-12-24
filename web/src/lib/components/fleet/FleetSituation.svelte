<script lang="ts">
	import Activity from '@lucide/svelte/icons/activity';
	import Bell from '@lucide/svelte/icons/bell';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import OctagonAlert from '@lucide/svelte/icons/octagon-exclamation-point';
	import Power from '@lucide/svelte/icons/power';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import TriangleAlert from '@lucide/svelte/icons/triangle-exclamation-point';
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { ruleName } from '#lib/alerts/view.js';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import type { Status } from '#lib/fleet/status.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * The situation of the fleet in one sentence (V1-27), the first thing on the page: all well,
	 * or how many nodes need attention; below it what else is pending, each a link to its page.
	 * `counters` are the status filters.
	 */
	let {
		total,
		attention,
		worst,
		openAlerts,
		cause,
		securityNodes,
		rebootNodes,
		anomalyRate,
		counters
	}: {
		total: number;
		attention: number;
		worst: Status | undefined;
		openAlerts: number | undefined;
		/** The open alert many nodes share, named once (V1.1-16). */
		cause?: { alert: Alert; nodes: number };
		securityNodes: number;
		rebootNodes: number;
		anomalyRate: string | undefined;
		counters: Snippet;
	} = $props();

	const tone = $derived(
		attention === 0
			? 'border-l-ok-solid'
			: worst === 'critical'
				? 'border-l-critical-solid'
				: 'border-l-warning-solid'
	);
	const pill =
		'inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-0.5 hover:bg-muted';
</script>

<section
	aria-labelledby="situation-title"
	class="flex flex-col gap-3 rounded-xl border border-l-4 bg-card p-4 {tone}"
>
	<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
		<div class="flex min-w-60 flex-1 items-center gap-3">
			{#if attention === 0}
				<CircleCheck class="size-8 shrink-0 text-ok" aria-hidden="true" />
			{:else if worst === 'critical'}
				<OctagonAlert class="size-8 shrink-0 text-critical" aria-hidden="true" />
			{:else}
				<TriangleAlert class="size-8 shrink-0 text-warning" aria-hidden="true" />
			{/if}
			<div>
				<h2 id="situation-title" class="text-lg font-semibold">
					{attention === 0
						? m.fleet_situation_ok()
						: m.fleet_situation_attention({ count: attention })}
				</h2>
				{#if attention === 0}
					<p class="text-sm text-muted-foreground">{m.fleet_situation_ok_text({ count: total })}</p>
				{/if}
			</div>
		</div>
		{@render counters()}
	</div>
	{#if (openAlerts ?? 0) > 0 || securityNodes > 0 || rebootNodes > 0 || anomalyRate !== undefined}
		<ul class="flex flex-wrap gap-2 text-sm" aria-label={m.fleet_situation_pending()}>
			{#if openAlerts}
				<li>
					<a href={resolve('/(app)/alerts')} class="{pill} border-critical-solid/40 text-critical">
						<Bell class="size-3.5" aria-hidden="true" />
						{m.fleet_situation_alerts({ count: openAlerts })}
					</a>
				</li>
			{/if}
			{#if cause}
				{@const rule = ruleName(cause.alert, localeState.current)}
				<li>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() with the query of the filter -->
					<a href={`${resolve('/(app)/alerts')}?${new URLSearchParams({ q: rule })}`} class={pill}>
						{m.fleet_situation_cause({ rule, count: cause.nodes })}
					</a>
				</li>
			{/if}
			{#if securityNodes > 0}
				<li>
					<a href={resolve('/(app)/updates')} class="{pill} text-critical">
						<ShieldAlert class="size-3.5" aria-hidden="true" />
						{m.fleet_security_nodes({ count: securityNodes })}
					</a>
				</li>
			{/if}
			{#if rebootNodes > 0}
				<li>
					<a href={resolve('/(app)/updates')} class={pill}>
						<Power class="size-3.5" aria-hidden="true" />
						{m.fleet_situation_reboot({ count: rebootNodes })}
					</a>
				</li>
			{/if}
			{#if anomalyRate !== undefined}
				<li>
					<a href={resolve('/(app)/anomalies')} class="{pill} text-muted-foreground">
						<Activity class="size-3.5" aria-hidden="true" />
						{m.anomalies_fleet_rate({ rate: anomalyRate })}
					</a>
				</li>
			{/if}
		</ul>
	{/if}
</section>
