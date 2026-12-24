<script lang="ts">
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { AlertsState } from '#lib/alerts/alerts.svelte.js';
	import { ruleHelp, type RuleHelp } from '#lib/alerts/rulehelp.js';
	import { alertingApi } from '#lib/api/alerting.js';
	import { UrlFilter } from '#lib/navigation/filter.svelte.js';
	import {
		ALERT_FILTERS,
		byRule,
		bySection,
		countAlerts,
		filterAlerts,
		groupsOf,
		kinds,
		type Section
	} from '#lib/alerts/view.js';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { coversGroups } from '#lib/notify/forms.js';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';
	import AlertBundle from './AlertBundle.svelte';

	/** The active alerts with filters, refreshed every 15 s (M2-16). */
	let { onSilence }: { onSilence?: (alert: Alert) => void } = $props();
	const alerts = new AlertsState();
	const silenceGroups = $derived(sessionState.current?.silenceGroupIds ?? []);
	const filter = new UrlFilter(...ALERT_FILTERS);
	const stateFilter = $derived(kinds.find((k) => k === filter.values.state) ?? '');

	$effect(() => alerts.start());

	// The help of the rules for the ⓘ of each alert (V1-29), once per visit; without it the
	// alerts stay as they are.
	let help = $state.raw<Map<string, RuleHelp>>(new Map());
	$effect(() => {
		alertingApi.rules
			.listAlertRules({})
			.then((res) => (help = ruleHelp(res.rules)))
			.catch(() => (help = new Map()));
	});

	const list = $derived(alerts.alerts);
	const shown = $derived(
		filterAlerts(list, {
			search: filter.values.q,
			group: filter.values.group,
			state: stateFilter
		})
	);
	const counts = $derived(countAlerts(list));
	const groups = $derived(groupsOf(list));
	const now = $derived(new Date(alerts.updatedAt ?? Date.now()));
	const timeFormat = $derived(new Intl.DateTimeFormat(localeState.current, { timeStyle: 'short' }));

	// V1-27: what needs someone first; pending and resolved folded until opened or filtered.
	const sections = $derived(bySection(shown));
	const filtered = $derived(filter.active);
	let unfolded = $state<Section[]>(['open', 'handled']);
	const toggle = (s: Section) =>
		(unfolded = unfolded.includes(s) ? unfolded.filter((u) => u !== s) : [...unfolded, s]);
	const sectionTitle: Record<Section, () => string> = {
		open: () => m.alerts_section_open(),
		handled: () => m.alerts_section_handled(),
		pending: () => m.alerts_section_pending(),
		resolved: () => m.alerts_section_resolved()
	};

	const acknowledge = (list: Alert[]) =>
		alerts.acknowledge(list.flatMap((a) => (a.key ? [a.key] : [])));
	const silencer = (a: Alert) => (coversGroups(silenceGroups, [a.groupId]) ? onSilence : undefined);
</script>

{#if alerts.status === 'loading'}
	<p role="status" class="text-muted-foreground">{m.loading()}</p>
{:else if alerts.status === 'error'}
	<div class="flex flex-col items-start gap-3">
		<p role="alert" class="text-destructive">{m.error_unavailable()}</p>
		<Button variant="outline" onclick={() => alerts.load()}>{m.retry()}</Button>
	</div>
{:else if list.length === 0}
	<section
		class="flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center"
		aria-labelledby="alerts-empty"
	>
		<BellRing class="size-10 text-muted-foreground" aria-hidden="true" />
		<h2 id="alerts-empty" class="text-lg font-medium">{m.alerts_empty_title()}</h2>
		<p class="max-w-md text-sm text-muted-foreground">{m.alerts_empty_text()}</p>
	</section>
{:else}
	<div class="flex flex-col gap-4">
		<p class="text-sm">
			{m.alerts_summary({ firing: String(counts.firing), critical: String(counts.critical) })}
		</p>
		<div class="flex flex-wrap items-end gap-3" role="search" aria-label={m.alerts_filter()}>
			<div class="flex flex-col gap-1">
				<Label for="alerts-search">{m.alerts_search()}</Label>
				<Input
					id="alerts-search"
					type="search"
					class="w-64"
					bind:value={() => filter.values.q, (v) => filter.set('q', v)}
					placeholder={m.alerts_search_hint()}
				/>
			</div>
			<div class="flex flex-col gap-1">
				<Label for="alerts-state">{m.alerts_state()}</Label>
				<select
					id="alerts-state"
					class="h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
					bind:value={() => stateFilter, (v) => filter.set('state', v)}
				>
					<option value="">{m.alerts_state_all({ count: String(list.length) })}</option>
					<option value="firing">{m.alerts_state_firing({ count: String(counts.firing) })}</option>
					<option value="pending">
						{m.alerts_state_pending({ count: String(counts.pending) })}
					</option>
					<option value="resolved">
						{m.alerts_state_resolved({ count: String(counts.resolved) })}
					</option>
				</select>
			</div>
			{#if groups.length > 1}
				<div class="flex flex-col gap-1">
					<Label for="alerts-group">{m.alerts_group()}</Label>
					<select
						id="alerts-group"
						class="h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
						bind:value={() => filter.values.group, (v) => filter.set('group', v)}
					>
						<option value="">{m.alerts_group_all()}</option>
						{#each groups as g (g.id)}
							<option value={g.id}>{g.name}</option>
						{/each}
					</select>
				</div>
			{/if}
			{#if alerts.stale && alerts.updatedAt}
				<p role="status" class="ml-auto text-xs text-warning">
					{m.alerts_stale({ time: timeFormat.format(alerts.updatedAt) })}
				</p>
			{/if}
		</div>

		<p class="sr-only" role="status">
			{m.alerts_shown({ shown: String(shown.length), total: String(list.length) })}
		</p>
		{#if shown.length === 0}
			<div class="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
				<p>{m.alerts_no_match()}</p>
				<Button variant="outline" onclick={() => filter.clear()}>{m.alerts_reset_filter()}</Button>
			</div>
		{:else}
			{#each sections as sec (sec.section)}
				{@const open = filtered || unfolded.includes(sec.section)}
				<section class="flex flex-col gap-2" aria-labelledby="alerts-{sec.section}">
					<h2 id="alerts-{sec.section}">
						<button
							type="button"
							class="flex w-full items-center gap-2 text-left text-sm font-semibold disabled:cursor-default"
							aria-expanded={open}
							aria-controls="alerts-list-{sec.section}"
							disabled={filtered}
							onclick={() => toggle(sec.section)}
						>
							<ChevronDown
								class={['size-4 transition-transform', !open && '-rotate-90']}
								aria-hidden="true"
							/>
							{sectionTitle[sec.section]()}
							<span class="font-normal text-muted-foreground">({sec.alerts.length})</span>
							<span class="h-px flex-1 bg-border" aria-hidden="true"></span>
						</button>
					</h2>
					{#if open}
						<div
							id="alerts-list-{sec.section}"
							class="divide-y overflow-hidden rounded-lg border bg-card text-card-foreground"
						>
							{#each byRule(sec.alerts) as bundle (bundle.ruleId)}
								<AlertBundle
									alerts={bundle.alerts}
									{now}
									help={help.get(bundle.ruleId)}
									unfolded={filtered}
									onAcknowledge={acknowledge}
									{silencer}
								/>
							{/each}
						</div>
					{/if}
				</section>
			{/each}
		{/if}
	</div>
{/if}
