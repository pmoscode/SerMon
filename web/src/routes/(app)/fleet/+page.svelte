<script lang="ts">
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import Server from '@lucide/svelte/icons/server';
	import Plus from '@lucide/svelte/icons/plus';
	import Table from '@lucide/svelte/icons/table';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import type { NodeSummary } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
	import { attention } from '#lib/alerts/attention.js';
	import { fleetRate, loadRates } from '#lib/anomalies/fleet.js';
	import FleetAttention from '#lib/components/fleet/FleetAttention.svelte';
	import FleetHeader from '#lib/components/fleet/FleetHeader.svelte';
	import FleetSituation from '#lib/components/fleet/FleetSituation.svelte';
	import NodeTable from '#lib/components/fleet/NodeTable.svelte';
	import NodeTile from '#lib/components/fleet/NodeTile.svelte';
	import StatusBadge from '#lib/components/fleet/StatusBadge.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { FleetState } from '#lib/fleet/fleet.svelte.js';
	import {
		assess,
		byGroup,
		countByStatus,
		filterNodes,
		groupsOf,
		statuses,
		tagsOf,
		type Status
	} from '#lib/fleet/status.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { UrlFilter } from '#lib/navigation/filter.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	const VIEW_KEY = 'sermon-fleet-view';
	const COLLAPSED_KEY = 'sermon-fleet-collapsed';
	type View = 'tiles' | 'table';

	const fleet = new FleetState();
	const filter = new UrlFilter('q', 'group', 'status', 'tag');
	const status = $derived(statuses.find((s) => s === filter.values.status) ?? '');
	let view = $state<View>(readView());
	// Groups folded away (V1-27), kept like the view.
	let collapsed = $state<string[]>(readCollapsed());

	function readView(): View {
		try {
			return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'tiles';
		} catch {
			return 'tiles';
		}
	}

	function readCollapsed(): string[] {
		try {
			const value: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
			return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
		} catch {
			return [];
		}
	}

	function remember(key: string, value: string) {
		try {
			localStorage.setItem(key, value);
		} catch {
			// Storage blocked: the choice lasts for this page only.
		}
	}

	function setView(next: View) {
		view = next;
		remember(VIEW_KEY, next);
	}

	function toggleGroup(id: string) {
		collapsed = collapsed.includes(id) ? collapsed.filter((c) => c !== id) : [...collapsed, id];
		remember(COLLAPSED_KEY, JSON.stringify(collapsed));
	}

	$effect(() => fleet.start());

	// The open alerts (V1-27) raise the status of their nodes; they load after the first paint.
	type Open = (typeof import('#lib/alerts/live.js'))['openAlerts'];
	let openAlerts = $state<Open | undefined>();
	const alerts = $derived<Alert[]>(openAlerts?.alerts ?? []);
	const alertsLoaded = $derived(openAlerts?.loaded ?? false);
	$effect(() => {
		let stop: (() => void) | undefined;
		let gone = false;
		void import('#lib/alerts/live.js').then((mod) => {
			if (gone) return;
			stop = mod.openAlerts.use();
			openAlerts = mod.openAlerts;
		});
		return () => {
			gone = true;
			stop?.();
		};
	});

	// The fleet's anomaly rate (M4-25), every minute, in the situation.
	let anomalyRate = $state<number | undefined>();
	$effect(() => {
		const run = () => {
			const ids = untrack(() => (fleet.summary?.nodes ?? []).map((n) => n.nodeId));
			if (ids.length === 0) return;
			loadRates(ids)
				.then((rates) => (anomalyRate = fleetRate(rates)))
				.catch(() => (anomalyRate = undefined));
		};
		const first = setTimeout(run, 2000);
		const timer = setInterval(run, 60_000);
		return () => {
			clearTimeout(first);
			clearInterval(timer);
		};
	});
	// Suggested modules (M5-07) a little later: they are no part of the first load (budget).
	type Hints = typeof import('#lib/components/modules/FleetModuleHints.svelte').default;
	let ModuleHints = $state<Hints | undefined>();
	$effect(() => {
		const timer = setTimeout(() => {
			void import('#lib/components/modules/FleetModuleHints.svelte').then(
				(mod) => (ModuleHints = mod.default)
			);
		}, 2000);
		return () => clearTimeout(timer);
	});
	const percent = $derived(
		new Intl.NumberFormat(localeState.current, { style: 'percent', maximumFractionDigits: 1 })
	);

	const nodes = $derived(fleet.summary?.nodes ?? []);
	const needs = $derived(attention(nodes, alerts));
	const raised = $derived(new Map(needs.map((a) => [a.node.nodeId, a.status])));
	const statusOf = (n: NodeSummary): Status => raised.get(n.nodeId) ?? assess(n).status;
	const shown = $derived(
		filterNodes(
			nodes,
			{
				search: filter.values.q,
				group: filter.values.group,
				status,
				tag: filter.values.tag
			},
			statusOf
		)
	);
	const counts = $derived(countByStatus(nodes, statusOf));
	const filtered = $derived(filter.active);
	const sections = $derived(byGroup(shown));
	const openCount = $derived(needs.reduce((sum, a) => sum + a.alerts.length, 0));
	// Nodes with security updates (M4-15) and a pending reboot, in the situation.
	const securityNodes = $derived(nodes.filter((n) => n.securityUpdates > 0).length);
	const rebootNodes = $derived(nodes.filter((n) => n.rebootRequired).length);
	const groups = $derived(groupsOf(nodes));
	const tags = $derived(tagsOf(nodes));
	const now = $derived(new Date(fleet.updatedAt ?? Date.now()));
	const timeFormat = $derived(new Intl.DateTimeFormat(localeState.current, { timeStyle: 'short' }));

	const select =
		'h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none';
</script>

<svelte:head>
	<title>{m.fleet_title()} · SerMon</title>
</svelte:head>

<PageHeader title={m.fleet_title()} topic="pages/fleet">
	{#if fleet.stale && fleet.updatedAt}
		<p role="status" class="text-xs text-warning">
			{m.fleet_stale({ time: timeFormat.format(fleet.updatedAt) })}
		</p>
	{/if}
	{#if (sessionState.current?.enrollGroupIds.length ?? 0) > 0}
		<Button href={resolve('/(app)/nodes/add')} size="sm" class="ml-auto">
			<Plus aria-hidden="true" />
			{m.addnode_title()}
		</Button>
	{/if}
</PageHeader>

{#if fleet.status === 'loading'}
	<p role="status" class="text-muted-foreground">{m.loading()}</p>
{:else if fleet.status === 'error'}
	<div class="flex flex-col items-start gap-3">
		<p role="alert" class="text-destructive">{m.error_unavailable()}</p>
		<Button variant="outline" onclick={() => fleet.load()}>{m.retry()}</Button>
	</div>
{:else if nodes.length === 0}
	<section
		class="flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center"
		aria-labelledby="fleet-empty"
	>
		<Server class="size-10 text-muted-foreground" aria-hidden="true" />
		<h2 id="fleet-empty" class="text-lg font-medium">{m.fleet_empty_title()}</h2>
		<p class="max-w-md text-sm text-muted-foreground">{m.fleet_empty_text()}</p>
	</section>
{:else}
	<div class="flex flex-col gap-6">
		<!-- 1. The situation: all well, or how many need attention, and what else is pending. -->
		<FleetSituation
			total={nodes.length}
			attention={needs.length}
			worst={needs[0]?.status}
			openAlerts={alertsLoaded ? openCount : undefined}
			{securityNodes}
			{rebootNodes}
			anomalyRate={anomalyRate === undefined ? undefined : percent.format(anomalyRate)}
		>
			{#snippet counters()}
				<FleetHeader
					total={nodes.length}
					{counts}
					active={status}
					onSelect={(s) => filter.set('status', s)}
				/>
			{/snippet}
		</FleetSituation>

		<!-- 2. What needs attention, each with why. -->
		{#if needs.length > 0 && !filtered}
			<FleetAttention items={needs} {now} />
		{/if}

		{#if ModuleHints}
			<ModuleHints />
		{/if}

		<!-- 3. All nodes, by group; the details are one click away (node page, table). -->
		<section aria-labelledby="fleet-all" class="flex flex-col gap-3">
			<div class="flex flex-wrap items-end gap-3">
				<h2 id="fleet-all" class="mr-auto self-center text-sm font-semibold">
					{m.fleet_all_title()}
				</h2>
				<div class="flex flex-wrap items-end gap-3" role="search" aria-label={m.fleet_filter()}>
					<div class="flex flex-col gap-1">
						<Label for="fleet-search" class="text-xs">{m.fleet_search()}</Label>
						<Input
							id="fleet-search"
							type="search"
							class="w-56"
							bind:value={() => filter.values.q, (v) => filter.set('q', v)}
							placeholder={m.fleet_search_hint()}
						/>
					</div>
					{#if groups.length > 1}
						<div class="flex flex-col gap-1">
							<Label for="fleet-group" class="text-xs">{m.fleet_group()}</Label>
							<select
								id="fleet-group"
								class={select}
								bind:value={() => filter.values.group, (v) => filter.set('group', v)}
							>
								<option value="">{m.fleet_group_all()}</option>
								{#each groups as g (g.id)}
									<option value={g.id}>{g.name}</option>
								{/each}
							</select>
						</div>
					{/if}
					{#if tags.length > 0}
						<div class="flex flex-col gap-1">
							<Label for="fleet-tag" class="text-xs">{m.fleet_tag()}</Label>
							<select
								id="fleet-tag"
								class="{select} font-mono"
								bind:value={() => filter.values.tag, (v) => filter.set('tag', v)}
							>
								<option value="">{m.fleet_tag_all()}</option>
								{#each tags as pair (pair)}
									<option value={pair}>{pair}</option>
								{/each}
							</select>
						</div>
					{/if}
					<div role="group" aria-label={m.fleet_view()} class="inline-flex gap-1">
						<Button
							variant="ghost"
							size="icon-sm"
							aria-pressed={view === 'tiles'}
							aria-label={m.fleet_view_tiles()}
							title={m.fleet_view_tiles()}
							onclick={() => setView('tiles')}
						>
							<LayoutGrid aria-hidden="true" />
						</Button>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-pressed={view === 'table'}
							aria-label={m.fleet_view_table()}
							title={m.fleet_view_table()}
							onclick={() => setView('table')}
						>
							<Table aria-hidden="true" />
						</Button>
					</div>
				</div>
			</div>

			<p class="sr-only" role="status">
				{m.fleet_shown({ shown: String(shown.length), total: String(nodes.length) })}
			</p>
			{#if shown.length === 0}
				<div class="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
					<p>{m.fleet_no_match()}</p>
					<Button variant="outline" onclick={() => filter.clear()}>{m.fleet_reset_filter()}</Button>
				</div>
			{:else if view === 'table'}
				<NodeTable nodes={shown} sparklines={fleet.sparklines} {now} {statusOf} />
			{:else if sections.length === 1}
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
					{#each shown as node (node.nodeId)}
						<NodeTile
							{node}
							status={statusOf(node)}
							sparkline={fleet.sparklines[node.nodeId]}
							{now}
						/>
					{/each}
				</div>
			{:else}
				{#each sections as g (g.id)}
					{@const open = !collapsed.includes(g.id) || filtered}
					{@const problems = g.nodes.filter((n) => statusOf(n) !== 'ok')}
					<div class="flex flex-col gap-2">
						<h3>
							<button
								type="button"
								class="flex w-full items-center gap-2 rounded-md py-1 text-left text-sm hover:text-foreground"
								aria-expanded={open}
								aria-controls="fleet-group-{g.id}"
								disabled={filtered}
								onclick={() => toggleGroup(g.id)}
							>
								<ChevronDown
									class={['size-4 transition-transform', !open && '-rotate-90']}
									aria-hidden="true"
								/>
								<span class="font-medium">{g.name}</span>
								<span class="text-muted-foreground">({g.nodes.length})</span>
								{#if problems.length > 0}
									<StatusBadge status={statusOf(problems[0])} />
								{/if}
								<span class="h-px flex-1 bg-border" aria-hidden="true"></span>
							</button>
						</h3>
						{#if open}
							<div
								id="fleet-group-{g.id}"
								class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
							>
								{#each g.nodes as node (node.nodeId)}
									<NodeTile
										{node}
										status={statusOf(node)}
										sparkline={fleet.sparklines[node.nodeId]}
										{now}
										level={4}
									/>
								{/each}
							</div>
						{/if}
					</div>
				{/each}
			{/if}
		</section>
	</div>
{/if}
