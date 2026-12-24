<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { NodeAnomalies, provideNodeAnomalies } from '#lib/anomalies/node.svelte.js';
	import MetricChart from '#lib/charts/MetricChart.svelte';
	import type { Component } from 'svelte';
	import type { Range } from '#lib/stores/timerange.svelte.js';
	import type { Unit } from '#lib/format/format.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import NodeFacts from '#lib/components/node/NodeFacts.svelte';
	import NodeOverview from '#lib/components/node/NodeOverview.svelte';
	import NodeOnlineWindows from '#lib/components/node/NodeOnlineWindows.svelte';
	import NodeTags from '#lib/components/node/NodeTags.svelte';
	import TimeRangePicker from '#lib/components/time/TimeRangePicker.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import { nodeTabs, parseNodeRange } from '#lib/alerts/links.js';
	import type { LogFilter } from '#lib/logs/filter.js';
	import type { SecurityFilter } from '#lib/security/filter.js';
	import { displayText } from '#lib/logs/text.js';
	import { NodeState } from '#lib/node/node.svelte.js';
	import { updateAddress } from '#lib/navigation/navigate.js';
	import { tabOf, withTab } from '#lib/navigation/tabs.js';
	import { m } from '#lib/paraglide/messages.js';
	import { timeRange } from '#lib/stores/timerange.svelte.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import { SecuritySource } from '#lib/api/gen/sermon/web/v1/node_pb.js';
	import { assess, type Status } from '#lib/fleet/status.js';

	/** Charts follow the time range; in live mode it moves on every 10 s. */
	const LIVE_INTERVAL = 10_000;

	const nodeState = new NodeState(page.params.id ?? '');
	// The anomaly band of every chart and the learning phase (M4-25).
	const anomalies = new NodeAnomalies(page.params.id ?? '');
	provideNodeAnomalies(anomalies);
	// A link from an alert (M3-19) names the range of the charts and the area to open; the open
	// area stays in the URL (V1.1-13).
	const linked = parseNodeRange(page.url.searchParams);
	if (linked) timeRange.zoom(linked.from, linked.to);
	const tab = $derived(tabOf(page.url.searchParams, nodeTabs));
	const show = (next: string) => updateAddress(withTab(page.url, next, nodeTabs, ['from', 'to']));
	// The filter of the logs tab, from its first opening (the module loads with the tab).
	let logFilter = $state<LogFilter | undefined>();
	// The filter of the security tab, from its first opening (the module loads with the tab).
	let securityFilter = $state<SecurityFilter | undefined>();

	$effect(() => nodeState.start());
	$effect(() => {
		void anomalies.load(timeRange.range);
	});

	// "What was unusual?" for the range marked by zooming; the panel loads on demand (M2-34).
	type Unusual = Component<{ range: Range; nodeId?: string; auto?: boolean }>;
	let Unusual = $state<Unusual | undefined>();
	let checked = $state<Range | undefined>();
	async function checkUnusual() {
		Unusual ??= (await import('#lib/components/anomalies/UnusualPanel.svelte')).default as Unusual;
		checked = { ...timeRange.range };
	}
	$effect(() => {
		const timer = setInterval(() => timeRange.refresh(), LIVE_INTERVAL);
		return () => clearInterval(timer);
	});

	// The node's open alerts (V1-27): its status and the findings of the overview. Loaded after
	// the first paint like the count in the navigation (budget).
	type Lazy = typeof import('#lib/alerts/live.js');
	let lazy = $state<Lazy | undefined>();
	const alerts = $derived<Alert[]>(
		lazy?.openAlerts.open.filter((a) => a.key?.nodeId === nodeState.id) ?? []
	);
	const raised = $derived.by((): Status | undefined => {
		const node = nodeState.node;
		if (!lazy || !node) return undefined;
		const figures = assess({
			online: node.online,
			figures: node.figures,
			deactivated: node.deactivatedAt !== undefined,
			scheduledOff: node.scheduledOff
		});
		return lazy.raise(figures.status, alerts);
	});
	const ruleName = $derived(
		lazy ? (a: Alert) => lazy!.ruleName(a, localeState.current) : undefined
	);
	$effect(() => {
		let stop: (() => void) | undefined;
		let gone = false;
		const timer = setTimeout(() => {
			void import('#lib/alerts/live.js').then((mod) => {
				if (gone) return;
				stop = mod.openAlerts.use();
				lazy = mod;
			});
		}, 1500);
		return () => {
			gone = true;
			clearTimeout(timer);
			stop?.();
		};
	});

	/** The tabs with charts: they get the time range (V1-27). */
	const CHART_TABS = new Set(['overview', 'cpu', 'memory', 'disk', 'network', 'updates']);

	const id = $derived(nodeState.id);
	const now = $derived(new Date(nodeState.updatedAt));
</script>

{#snippet rangeBar()}
	<div class="flex flex-col gap-2">
		<div class="flex flex-wrap items-center gap-2">
			<TimeRangePicker />
			<Button variant="outline" size="sm" onclick={checkUnusual}>
				{m.unusual_title()}
			</Button>
			{#if anomalies.learningDay > 0}
				<span class="ml-auto inline-flex items-center gap-1 text-sm text-muted-foreground">
					{m.anomaly_learning({ day: anomalies.learningDay })}
					<HelpTip topic="concepts/anomalies" />
				</span>
			{/if}
		</div>
		{#if Unusual && checked}
			<Unusual nodeId={id} range={checked} auto />
		{/if}
	</div>
{/snippet}

<svelte:head>
	<title>{nodeState.node ? displayText(nodeState.node.hostname) : m.node_title()} · SerMon</title>
</svelte:head>

<nav aria-label={m.node_breadcrumb()} class="mb-3 text-sm text-muted-foreground">
	<a href={resolve('/(app)/fleet')} class="inline-flex items-center gap-1 hover:text-foreground">
		<ArrowLeft class="size-4" aria-hidden="true" />
		{m.node_back()}
	</a>
</nav>

{#if nodeState.status === 'loading'}
	<p role="status" class="text-muted-foreground">{m.loading()}</p>
{:else if nodeState.status === 'not_found'}
	<section class="flex flex-col items-start gap-2" aria-labelledby="node-missing">
		<h1 id="node-missing" class="text-2xl font-semibold tracking-tight">{m.node_not_found()}</h1>
		<p class="text-sm text-muted-foreground">{m.node_not_found_text()}</p>
	</section>
{:else if nodeState.status === 'error' || !nodeState.node}
	<div class="flex flex-col items-start gap-3">
		<p role="alert" class="text-destructive">{m.error_unavailable()}</p>
		<Button variant="outline" onclick={() => nodeState.load()}>{m.retry()}</Button>
	</div>
{:else}
	<div class="flex flex-col gap-6">
		<NodeFacts node={nodeState.node} {now} status={raised}>
			{#snippet actions()}
				<!-- eslint-disable svelte/no-navigation-without-resolve -- resolve() with the query of the comparison -->
				<Button variant="outline" size="sm" href={`${resolve('/(app)/compare')}?node=${id}`}>
					{m.node_compare()}
				</Button>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/snippet}
			{#snippet tags()}
				<NodeTags node={nodeState.node!} onchange={() => void nodeState.load()} />
				<NodeOnlineWindows node={nodeState.node!} onchange={() => void nodeState.load()} />
			{/snippet}
		</NodeFacts>
		<!-- Only a node without (verified) security events shows the notice: it loads then (budget). -->
		{#if nodeState.node.securitySource === SecuritySource.NONE || nodeState.node.securitySource === SecuritySource.FILE_UNVERIFIED}
			{#await import('#lib/components/node/SecuritySourceNotice.svelte') then { default: SecuritySourceNotice }}
				<SecuritySourceNotice node={nodeState.node} />
			{/await}
		{/if}

		<Tabs.Root bind:value={() => tab, show}>
			<!-- From the overview down to the details: resources, activity, maintenance, settings (V1-27). -->
			<Tabs.List aria-label={m.node_areas()} class="justify-start">
				<Tabs.Trigger value="overview">{m.node_tab_overview()}</Tabs.Trigger>
				<span class="mx-1 h-5 w-px bg-border" aria-hidden="true"></span>
				<Tabs.Trigger value="cpu">{m.node_tab_cpu()}</Tabs.Trigger>
				<Tabs.Trigger value="memory">{m.node_tab_memory()}</Tabs.Trigger>
				<Tabs.Trigger value="disk">{m.node_tab_disk()}</Tabs.Trigger>
				<Tabs.Trigger value="network">{m.node_tab_network()}</Tabs.Trigger>
				<span class="mx-1 h-5 w-px bg-border" aria-hidden="true"></span>
				<Tabs.Trigger value="processes">{m.node_tab_processes()}</Tabs.Trigger>
				<Tabs.Trigger value="logs">{m.node_tab_logs()}</Tabs.Trigger>
				<Tabs.Trigger value="security">{m.node_tab_security()}</Tabs.Trigger>
				<span class="mx-1 h-5 w-px bg-border" aria-hidden="true"></span>
				<Tabs.Trigger value="updates">{m.node_tab_updates()}</Tabs.Trigger>
				<Tabs.Trigger value="modules">{m.node_tab_modules()}</Tabs.Trigger>
				<span class="mx-1 h-5 w-px bg-border" aria-hidden="true"></span>
				<Tabs.Trigger value="identity">{m.node_tab_identity()}</Tabs.Trigger>
			</Tabs.List>

			{#if CHART_TABS.has(tab)}
				<!-- The time range of the charts, only where there are charts. -->
				<div class="pt-4">{@render rangeBar()}</div>
			{/if}

			<Tabs.Content value="overview" class="pt-4">
				<NodeOverview node={nodeState.node} {now} {alerts} {ruleName} onTab={show} />
			</Tabs.Content>

			<!-- The resource areas load when their tab opens (V1-27, budget). -->
			<Tabs.Content value="cpu" class="pt-4">
				{#if tab === 'cpu'}
					{#await import('#lib/components/node/NodeResources.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: NodeResources }}
						<NodeResources nodeId={id} area="cpu" filesystems={nodeState.filesystems} {now} />
					{/await}
				{/if}
			</Tabs.Content>
			<Tabs.Content value="memory" class="pt-4">
				{#if tab === 'memory'}
					{#await import('#lib/components/node/NodeResources.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: NodeResources }}
						<NodeResources nodeId={id} area="memory" filesystems={nodeState.filesystems} {now} />
					{/await}
				{/if}
			</Tabs.Content>
			<Tabs.Content value="disk" class="pt-4">
				{#if tab === 'disk'}
					{#await import('#lib/components/node/NodeResources.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: NodeResources }}
						<NodeResources nodeId={id} area="disk" filesystems={nodeState.filesystems} {now} />
					{/await}
				{/if}
			</Tabs.Content>
			<Tabs.Content value="network" class="pt-4">
				{#if tab === 'network'}
					{#await import('#lib/components/node/NodeResources.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: NodeResources }}
						<NodeResources nodeId={id} area="network" filesystems={nodeState.filesystems} {now} />
					{/await}
				{/if}
			</Tabs.Content>

			<!-- Loaded and streamed only while open: the agent sends processes only on demand (KONZEPT §9). -->
			<Tabs.Content value="processes" class="pt-4">
				{#if tab === 'processes'}
					{#await import('#lib/components/processes/ProcessView.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: ProcessView }}
						<ProcessView nodeId={id} />
					{/await}
				{/if}
			</Tabs.Content>
			<!-- Loaded on demand: keeps the first load of the page within its budget (KONZEPT §17). -->
			<Tabs.Content value="logs" class="flex flex-col gap-3 pt-4">
				{#if tab === 'logs'}
					{#await Promise.all( [import('#lib/logs/filter.js'), import('#lib/components/logs/LogExplorer.svelte')] )}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then [filters, { default: LogExplorer }]}
						{@const shown = logFilter ?? filters.emptyFilter()}
						<Button
							href={`${resolve('/(app)/logs')}?${filters.filterParams({ ...shown, nodes: [id] })}`}
							variant="link"
							size="sm"
							class="self-end px-0"
						>
							{m.node_logs_open()}
						</Button>
						<LogExplorer filter={shown} onFilter={(f) => (logFilter = f)} fixedNode={id} />
					{/await}
				{/if}
			</Tabs.Content>
			<Tabs.Content value="security" class="flex flex-col gap-3 pt-4">
				{#if tab === 'security'}
					{#await Promise.all( [import('#lib/security/filter.js'), import('#lib/components/securityevents/SecurityDashboard.svelte')] )}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then [filters, { default: SecurityDashboard }]}
						{@const shown = securityFilter ?? filters.emptySecurityFilter()}
						<Button
							href={`${resolve('/(app)/security')}?${filters.securityFilterParams({ ...shown, nodes: [id] })}`}
							variant="link"
							size="sm"
							class="self-end px-0"
						>
							{m.node_security_open()}
						</Button>
						<SecurityDashboard
							filter={shown}
							onFilter={(f) => (securityFilter = f)}
							fixedNode={id}
						/>
					{/await}
				{/if}
			</Tabs.Content>
			<Tabs.Content value="updates" class="flex flex-col gap-6 pt-4">
				<!-- The derived series of the updates (M4-16), written by the server with the metrics. -->
				<MetricChart
					nodeId={id}
					title={m.chart_updates()}
					unit="count"
					height={140}
					queries={[
						{ metric: 'sermon_updates_pending', label: m.chart_updates_all() },
						{ metric: 'sermon_updates_security_pending', label: m.chart_updates_security() }
					]}
				/>
				{#if tab === 'updates'}
					{#await import('#lib/components/updates/NodeUpdates.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: NodeUpdates }}
						<NodeUpdates nodeId={id} groupId={nodeState.node.groupId} {now} />
					{/await}
				{/if}
			</Tabs.Content>

			<!-- Loaded on demand like the other tabs (budget, M4-27). -->
			<Tabs.Content value="modules" class="pt-4">
				{#if tab === 'modules'}
					{#await import('#lib/components/modules/NodeModules.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: NodeModules }}
						<!-- The time range only once a module has charts (V1.1-12). -->
						<NodeModules nodeId={id} {now} toolbar={rangeBar}>
							{#snippet chart(metric: string, title: string, unit: Unit)}
								<MetricChart nodeId={id} {title} {unit} height={140} queries={[{ metric }]} />
							{/snippet}
						</NodeModules>
					{/await}
				{/if}
			</Tabs.Content>

			<Tabs.Content value="identity" class="pt-4">
				{#if tab === 'identity'}
					{#await Promise.all( [import('#lib/components/node/NodeIdentity.svelte'), import('#lib/components/node/NodeGroupMove.svelte'), import('#lib/components/node/NodeLifecycle.svelte')] )}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then [{ default: NodeIdentity }, { default: NodeGroupMove }, { default: NodeLifecycle }]}
						<div class="flex flex-col gap-6">
							<NodeIdentity node={nodeState.node} {now} onchange={() => void nodeState.load()} />
							<NodeGroupMove node={nodeState.node} onchange={() => void nodeState.load()} />
							<NodeLifecycle node={nodeState.node} {now} onchange={() => void nodeState.load()} />
						</div>
					{/await}
				{/if}
			</Tabs.Content>
		</Tabs.Root>
	</div>
{/if}
