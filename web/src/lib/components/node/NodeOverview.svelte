<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import CircleOff from '@lucide/svelte/icons/circle-off';
	import TriangleAlert from '@lucide/svelte/icons/triangle-exclamation-point';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import { timestampDate } from '@bufbuild/protobuf/wkt';
	import { resolve } from '$app/paths';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import type { Node } from '#lib/api/gen/sermon/web/v1/node_pb.js';
	import MetricChart from '#lib/charts/MetricChart.svelte';
	import { assess, type Reason } from '#lib/fleet/status.js';
	import { formatAgo, formatPercent } from '#lib/format/format.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * The first tab of a node (V1-27): what is wrong with it, if anything, and the four charts
	 * that say most; each area's tab has the rest.
	 */
	let {
		node,
		now,
		alerts,
		ruleName,
		onTab
	}: {
		node: Node;
		now: Date;
		/** The node's open alerts and their names, loaded by the page on demand. */
		alerts: Alert[];
		ruleName?: (a: Alert) => string;
		onTab: (tab: string) => void;
	} = $props();

	const locale = $derived(localeState.current);
	const reasons = $derived(
		assess({
			online: node.online,
			figures: node.figures,
			deactivated: !!node.deactivatedAt,
			scheduledOff: node.scheduledOff
		}).reasons
	);
	const figure: Record<
		Reason,
		{ label: () => string; value: () => number | undefined; tab: string }
	> = {
		cpu: { label: () => m.figure_cpu(), value: () => node.figures?.cpuBusyRatio, tab: 'cpu' },
		memory: {
			label: () => m.figure_memory(),
			value: () => node.figures?.memoryUsedRatio,
			tab: 'memory'
		},
		filesystem: {
			label: () => m.figure_disk(),
			value: () => node.figures?.filesystemMaxUsedRatio,
			tab: 'disk'
		}
	};

	const findings = $derived(
		alerts.length + reasons.length + (node.online ? 0 : 1) + (node.lockedAt ? 1 : 0)
	);
	const notIdle = (labels: Record<string, string>) => labels.mode === 'idle';
	const item = 'flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm';
	const more =
		'ml-auto inline-flex items-center gap-0.5 text-muted-foreground hover:text-foreground';
</script>

<div class="flex flex-col gap-6">
	<section aria-labelledby="findings-title" class="flex flex-col gap-2">
		<h2 id="findings-title" class="text-sm font-semibold">{m.node_findings_title()}</h2>
		{#if findings === 0}
			<p
				class="flex items-center gap-2 rounded-lg border border-l-4 border-l-emerald-600 bg-card px-4 py-3 text-sm"
			>
				<CircleCheck class="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
				{m.node_findings_none()}
			</p>
		{:else}
			<ul class="divide-y rounded-lg border bg-card">
				{#if !node.online}
					<li class={item}>
						<CircleOff class="size-4 text-muted-foreground" aria-hidden="true" />
						{node.lastSeenAt
							? m.node_last_seen({ ago: formatAgo(timestampDate(node.lastSeenAt), now, locale) })
							: m.node_never_seen()}
					</li>
				{/if}
				{#if node.lockedAt}
					<li class={item}>
						<ShieldAlert class="size-4 text-red-700 dark:text-red-400" aria-hidden="true" />
						{m.node_locked_badge()}
						<button type="button" class={more} onclick={() => onTab('identity')}>
							{m.node_tab_identity()}<ChevronRight class="size-4" aria-hidden="true" />
						</button>
					</li>
				{/if}
				{#each reasons as r (r)}
					{@const f = figure[r]}
					<li class={item}>
						<TriangleAlert class="size-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
						<span>{f.label()}</span>
						<span class="font-mono tabular-nums">{formatPercent(f.value() ?? 0, locale)}</span>
						<button type="button" class={more} onclick={() => onTab(f.tab)}>
							{m.node_findings_details()}<ChevronRight class="size-4" aria-hidden="true" />
						</button>
					</li>
				{/each}
				{#each alerts as a, i (i)}
					<li class={item}>
						<Bell class="size-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
						<span class="sr-only">{m.fleet_attention_alert()}:</span>
						<span>{ruleName?.(a) ?? a.key?.ruleId}</span>
						{#if a.since}
							<span class="text-xs text-muted-foreground">
								{formatAgo(timestampDate(a.since), now, locale)}
							</span>
						{/if}
						<a href={resolve('/(app)/alerts')} class={more}>
							{m.nav_alerts()}<ChevronRight class="size-4" aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section aria-labelledby="overview-charts" class="flex flex-col gap-2">
		<h2 id="overview-charts" class="text-sm font-semibold">{m.node_overview_charts()}</h2>
		<div class="grid gap-6 lg:grid-cols-2">
			<MetricChart
				nodeId={node.id}
				title={m.chart_cpu_modes()}
				unit="ratio_ppm"
				height={160}
				queries={[{ metric: 'sermon_cpu_utilization_ratio', skip: notIdle }]}
			/>
			<MetricChart
				nodeId={node.id}
				title={m.chart_memory()}
				unit="bytes"
				height={160}
				queries={[
					{ metric: 'sermon_memory_used_bytes', label: m.chart_used() },
					{ metric: 'sermon_memory_available_bytes', label: m.chart_available() }
				]}
			/>
			<MetricChart
				nodeId={node.id}
				title={m.chart_overview_network()}
				unit="bytes_per_second"
				height={160}
				queries={[
					{ metric: 'sermon_network_receive_bytes_per_second', label: '↓' },
					{ metric: 'sermon_network_transmit_bytes_per_second', label: '↑' }
				]}
			/>
			<MetricChart
				nodeId={node.id}
				title={m.chart_overview_disk()}
				unit="bytes_per_second"
				height={160}
				queries={[
					{ metric: 'sermon_disk_read_bytes_per_second', label: m.chart_read() },
					{ metric: 'sermon_disk_write_bytes_per_second', label: m.chart_write() }
				]}
			/>
		</div>
	</section>
</div>
