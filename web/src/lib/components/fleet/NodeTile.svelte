<script lang="ts">
	import { timestampDate } from '@bufbuild/protobuf/wkt';
	import { resolve } from '$app/paths';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import type { NodeSummary } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
	import { assess, type Status } from '#lib/fleet/status.js';
	import type { Spark } from '#lib/fleet/fleet.svelte.js';
	import { formatAgo, formatDuration, formatPercent } from '#lib/format/format.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { displayText } from '#lib/logs/text.js';
	import { m } from '#lib/paraglide/messages.js';
	import AlertNames from './AlertNames.svelte';
	import Meter from './Meter.svelte';
	import Sparkline from './Sparkline.svelte';
	import StatusBadge from './StatusBadge.svelte';
	import TagList from './TagList.svelte';
	import UpdateBadges from './UpdateBadges.svelte';

	/**
	 * A node of the fleet at a glance (V1-27): name, status, its open alerts, the three gauges,
	 * uptime and the CPU trend; network and load are in the table and on the node's page. `status`
	 * raised by the alerts; `group` names the group where the tile stands outside of it.
	 */
	let {
		node,
		status,
		now,
		sparkline,
		alerts = [],
		group = false,
		level = 3
	}: {
		node: NodeSummary;
		status?: Status;
		now: Date;
		sparkline?: Spark;
		alerts?: Alert[];
		group?: boolean;
		level?: 3 | 4;
	} = $props();

	const shown = $derived(status ?? assess(node).status);
	const f = $derived(node.figures);
	const locale = $derived(localeState.current);
</script>

<article
	class="relative flex flex-col gap-3 rounded-lg border bg-card p-3 transition-shadow focus-within:ring-2 focus-within:ring-ring/50 hover:shadow-md data-[status=critical]:border-critical-solid/60 data-[status=warning]:border-warning-solid/60"
	data-status={shown}
	aria-labelledby="node-{node.nodeId}"
>
	<header class="flex items-start justify-between gap-2">
		<div class="min-w-0">
			<svelte:element this={`h${level}`} id="node-{node.nodeId}" class="truncate font-medium">
				<!-- The whole tile is the link's target area (after::), the name stays its text. -->
				<a
					href={resolve('/(app)/nodes/[id]', { id: node.nodeId })}
					class="outline-none after:absolute after:inset-0 after:content-[''] hover:underline"
				>
					{displayText(node.hostname)}
				</a>
			</svelte:element>
			<p class="truncate text-xs text-muted-foreground">
				{#if group}{node.groupName} ·{/if}
				{node.osId}
				{node.osVersion}
			</p>
		</div>
		<StatusBadge status={shown} class="shrink-0" />
	</header>
	<AlertNames {alerts} />
	{#if node.online}
		<div class="grid grid-cols-3 gap-3">
			<Meter label={m.figure_cpu()} value={f?.cpuBusyRatio} />
			<Meter label={m.figure_memory()} value={f?.memoryUsedRatio} />
			<Meter label={m.figure_disk()} value={f?.filesystemMaxUsedRatio} />
		</div>
		<!-- KONZEPT §16: uptime and the CPU of the last 15 minutes, in one quiet line. -->
		<div class="flex items-center gap-3 text-xs text-muted-foreground">
			<span class="shrink-0">
				{m.figure_uptime()}: {f?.uptimeSeconds === undefined
					? m.value_missing()
					: formatDuration(f.uptimeSeconds, locale)}
			</span>
			{#if sparkline && sparkline.values.length > 1}
				<span class="shrink-0">{m.fleet_trend()}</span>
				<div class="min-w-0 flex-1">
					<Sparkline
						values={sparkline.values}
						times={sparkline.times}
						texts={sparkline.values.map((v) => formatPercent(v, locale))}
						name={m.figure_cpu()}
						height={18}
					/>
				</div>
			{/if}
		</div>
	{:else}
		<p class="text-sm text-muted-foreground">
			{node.lastSeenAt
				? m.node_last_seen({ ago: formatAgo(timestampDate(node.lastSeenAt), now, locale) })
				: m.node_never_seen()}
		</p>
	{/if}
	{#if Object.keys(node.tags).length > 0 || node.securityUpdates > 0 || node.rebootRequired}
		<!-- Above the link's target area: tags and badges stay readable and selectable. -->
		<div class="relative flex flex-wrap items-center gap-1">
			<TagList tags={node.tags} />
			<UpdateBadges {node} />
		</div>
	{/if}
</article>
