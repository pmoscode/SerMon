<script lang="ts">
	import { displayText } from '#lib/logs/text.js';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import { timestampDate } from '@bufbuild/protobuf/wkt';
	import type { Snippet } from 'svelte';
	import type { Node } from '#lib/api/gen/sermon/web/v1/node_pb.js';
	import TagList from '#lib/components/fleet/TagList.svelte';
	import Meter from '#lib/components/fleet/Meter.svelte';
	import StatusBadge from '#lib/components/fleet/StatusBadge.svelte';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { assess, type Status } from '#lib/fleet/status.js';
	import {
		formatAgo,
		formatBytes,
		formatDuration,
		formatTimestamp,
		formatValue
	} from '#lib/format/format.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * Header of the node detail (KONZEPT §8.2, §16, V1-27): who it is, how it is and the key
	 * figures at once; the system's details fold out. `actions` go to the right of the name. Tags
	 * and online windows take a line only if set; they are edited in the tab "Manage" (V1.1-17).
	 */
	let {
		node,
		now,
		status,
		actions
	}: {
		node: Node;
		now: Date;
		/** The status raised by open alerts (V1-27); without: from the figures. */
		status?: Status;
		actions?: Snippet;
	} = $props();
	const locale = $derived(localeState.current);
	const f = $derived(node.figures);
	let details = $state(false);
	const tagged = $derived(Object.keys(node.tags).length > 0);
</script>

<section class="flex flex-col gap-4 rounded-xl border bg-card p-4" aria-labelledby="node-title">
	<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
		<div class="min-w-0">
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
				<h1 id="node-title" class="text-2xl font-semibold tracking-tight break-all">
					{displayText(node.hostname)}
				</h1>
				<StatusBadge
					status={status ??
						assess({
							online: node.online,
							figures: node.figures,
							deactivated: node.deactivatedAt !== undefined,
							scheduledOff: node.scheduledOff
						}).status}
					class="text-sm"
				/>
				{#if node.lockedAt}
					<!-- A lock refuses the agent's certificate: visible at once, details in the tab. -->
					<span class="inline-flex items-center gap-1 text-sm font-medium text-critical">
						<ShieldAlert class="size-4" aria-hidden="true" />
						{m.node_locked_badge()}
					</span>
				{/if}
				{#if node.deletionDueAt}
					<!-- M5-29: named in text; the icon stays out of the page's first load (budget). -->
					<span class="text-sm font-medium text-critical">
						{m.node_deletion_badge({
							date: formatTimestamp(Number(node.deletionDueAt.seconds), locale)
						})}
					</span>
				{/if}
			</div>
			<p class="text-sm text-muted-foreground">
				{node.groupName} · {node.osId}
				{node.osVersion} · {node.architecture} ·
				{node.lastSeenAt
					? m.node_contact_ago({ ago: formatAgo(timestampDate(node.lastSeenAt), now, locale) })
					: m.node_never_seen()}
			</p>
			{#if tagged || node.nextWindowTime}
				<div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
					<TagList tags={node.tags} />
					{#if node.nextWindowTime}
						<span class="text-muted-foreground">
							{m.online_windows_next({
								time: formatTimestamp(Number(node.nextWindowTime.seconds), locale)
							})}
						</span>
					{/if}
				</div>
			{/if}
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<Button
				variant="ghost"
				size="sm"
				aria-expanded={details}
				aria-controls="node-details"
				onclick={() => (details = !details)}
			>
				{m.node_details()}
				<ChevronDown class={['transition-transform', details && 'rotate-180']} aria-hidden="true" />
			</Button>
			{@render actions?.()}
		</div>
	</div>
	{#if node.online}
		<div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
			<Meter label={m.figure_cpu()} value={f?.cpuBusyRatio} topic="figures/cpu_busy" />
			<Meter label={m.figure_memory()} value={f?.memoryUsedRatio} topic="figures/memory_used" />
			<Meter
				label={m.figure_disk()}
				value={f?.filesystemMaxUsedRatio}
				topic="figures/filesystem_max_used"
			/>
			<div class="flex flex-col gap-1 text-xs">
				<span class="flex items-center gap-0.5 text-muted-foreground">
					{m.figure_load()}<HelpTip topic="figures/load_per_cpu" />
				</span>
				<span class="font-mono text-sm tabular-nums">
					{f?.loadPerCpu === undefined ? '–' : formatValue('load', f.loadPerCpu, locale)}
				</span>
			</div>
		</div>
	{/if}
	{#if details}
		<dl
			id="node-details"
			class="grid grid-cols-2 gap-x-6 gap-y-2 border-t pt-3 text-sm sm:grid-cols-3 lg:grid-cols-6"
		>
			<div>
				<dt class="text-xs text-muted-foreground">{m.node_kernel()}</dt>
				<dd class="font-mono break-all">{node.kernelRelease || '–'}</dd>
			</div>
			<div>
				<dt class="text-xs text-muted-foreground">{m.node_cpus()}</dt>
				<dd class="font-mono tabular-nums">{node.cpuCount}</dd>
			</div>
			<div>
				<dt class="text-xs text-muted-foreground">{m.node_memory()}</dt>
				<dd class="font-mono tabular-nums">{formatBytes(Number(node.memoryBytes), locale)}</dd>
			</div>
			<div>
				<dt class="flex items-center gap-0.5 text-xs text-muted-foreground">
					{m.figure_uptime()}<HelpTip topic="figures/uptime" />
				</dt>
				<dd>{f?.uptimeSeconds === undefined ? '–' : formatDuration(f.uptimeSeconds, locale)}</dd>
			</div>
			<div>
				<dt class="text-xs text-muted-foreground">{m.node_agent()}</dt>
				<dd class="font-mono">{node.agentVersion || '–'}</dd>
			</div>
			<div>
				<dt class="text-xs text-muted-foreground">{m.node_enrolled()}</dt>
				<dd>
					{node.enrolledAt
						? formatTimestamp(timestampDate(node.enrolledAt).getTime() / 1000, locale)
						: '–'}
				</dd>
			</div>
		</dl>
	{/if}
</section>
