<script lang="ts">
	import BellOff from '@lucide/svelte/icons/bell-off';
	import ChartLine from '@lucide/svelte/icons/chart-line';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import CheckCheck from '@lucide/svelte/icons/check-check';
	import Repeat from '@lucide/svelte/icons/repeat';
	import ScrollText from '@lucide/svelte/icons/scroll-text';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import { timestampDate } from '@bufbuild/protobuf/wkt';
	import { resolve } from '$app/paths';
	import { chartsQuery } from '#lib/alerts/links.js';
	import {
		alertValue,
		dimensionText,
		edge,
		fieldLabel,
		fieldValue,
		ruleName,
		shownFields,
		unverifiedSource
	} from '#lib/alerts/view.js';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { formatAgo } from '#lib/format/format.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { alertLogsQuery } from '#lib/logs/link.js';
	import { displayText } from '#lib/logs/text.js';
	import { m } from '#lib/paraglide/messages.js';
	import AlertStateBadge from './AlertStateBadge.svelte';
	import AlertTimeline from './AlertTimeline.svelte';
	import RuleHelpTip from './RuleHelpTip.svelte';
	import type { RuleHelp } from '#lib/alerts/rulehelp.js';

	/**
	 * One alert as a row (V1.1-16) with its state, values and actions. Host names, dimensions and
	 * fields come from the monitored hosts: they are shown as text only (no {@html}).
	 */
	let {
		alert,
		now,
		onAcknowledge,
		onSilence,
		help,
		bundled = false
	}: {
		alert: Alert;
		/** Below its rule (AlertBundle): the row is about the host. */
		bundled?: boolean;
		/** The help of the alert's rule (V1-29), when the rules are loaded. */
		help?: RuleHelp;
		now: Date;
		onAcknowledge: (alert: Alert) => Promise<string>;
		/** Set when the caller may silence the alert's group: opens a prefilled silence. */
		onSilence?: (alert: Alert) => void;
	} = $props();

	let open = $state(false);
	let busy = $state(false);
	let error = $state('');

	const name = $derived(ruleName(alert, localeState.current));
	const dimension = $derived(dimensionText(alert));
	const since = $derived(alert.since ? timestampDate(alert.since) : undefined);
	/** When it began to fire; pending alerts by their start. */
	const fired = $derived(alert.fireTime ? timestampDate(alert.fireTime) : since);
	const unverified = $derived(unverifiedSource(alert.fields));
	const fields = $derived(shownFields(alert));
	const historyId = $derived(
		`history-${alert.key?.ruleId}-${alert.key?.nodeId}-${alert.key?.dimension}`.replace(
			/[^A-Za-z0-9_-]/g,
			'_'
		)
	);

	async function acknowledge() {
		busy = true;
		error = await onAcknowledge(alert);
		busy = false;
	}
</script>

{#snippet place()}
	<a
		class="font-medium text-foreground underline-offset-4 hover:underline"
		href={resolve('/(app)/nodes/[id]', { id: alert.key?.nodeId ?? '' })}
	>
		{displayText(alert.hostname)}
	</a>
{/snippet}

<article
	class="flex flex-wrap items-start gap-x-3 gap-y-1.5 border-l-4 px-3 py-2.5 {edge(alert.state)}"
	aria-label={`${name} – ${alert.hostname}`}
>
	<AlertStateBadge state={alert.state} class="mt-0.5 w-full shrink-0 sm:w-20" />
	<div class="flex min-w-56 flex-1 flex-col gap-0.5 text-sm">
		<div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-muted-foreground">
			<!-- Below the sections of the list (V1-27); the rule's help next to its name (V1-29). -->
			{#if bundled}
				<h4>
					<span class="sr-only">{name} {m.alert_on()}</span>
					{@render place()}
				</h4>
			{:else}
				<h3 class="flex items-center gap-0.5 font-medium break-words text-foreground">
					<span>{name}</span>
					{#if help}<RuleHelpTip {name} {help} />{/if}
				</h3>
				<span>{m.alert_on()} {@render place()}</span>
			{/if}
			<span>· {alert.groupName}</span>
			{#if dimension}
				<span class="break-all">· {dimension}</span>
			{/if}
			{#if alert.muted}
				<span
					class="inline-flex items-center gap-1 rounded-md border px-1.5 text-xs"
					title={m.alert_muted_hint()}
				>
					<BellOff class="size-3.5" aria-hidden="true" />
					{m.alert_muted()}
					<span class="sr-only">– {m.alert_muted_hint()}</span>
				</span>
			{/if}
			{#if alert.flapping}
				<span
					class="inline-flex items-center gap-1 rounded-md border px-1.5 text-xs"
					title={m.alert_flapping_hint()}
				>
					<Repeat class="size-3.5" aria-hidden="true" />
					{m.alert_flapping()}
					<span class="sr-only">– {m.alert_flapping_hint()}</span>
				</span>
			{/if}
		</div>

		<dl class="flex flex-wrap gap-x-4 gap-y-0.5">
			<div class="flex gap-1">
				<dt class="text-muted-foreground">{m.alert_value()}</dt>
				<dd class="tabular-nums">{alertValue(alert.unit, alert.value, localeState.current)}</dd>
			</div>
			{#if since}
				<div class="flex gap-1">
					<dt class="text-muted-foreground">{m.alert_since()}</dt>
					<dd>
						<time datetime={since.toISOString()}>{formatAgo(since, now, localeState.current)}</time>
					</dd>
				</div>
			{/if}
			{#each fields as [field, value] (field)}
				<div class="flex gap-1">
					<dt class="shrink-0 text-muted-foreground">{fieldLabel(field)}</dt>
					<dd class="break-all">{fieldValue(field, value, localeState.current)}</dd>
				</div>
			{/each}
		</dl>

		{#if unverified}
			<p role="note" class="inline-flex items-center gap-1 text-warning">
				<ShieldAlert class="size-4 shrink-0" aria-hidden="true" />
				{m.alert_source_unverified_note()}
				<HelpTip topic="concepts/unverified-source" />
			</p>
		{/if}

		{#if alert.acknowledgedBy}
			<p class="inline-flex items-center gap-1 text-muted-foreground">
				<CheckCheck class="size-4 shrink-0" aria-hidden="true" />
				{m.alert_acknowledged({
					name: alert.acknowledgedBy,
					ago: alert.acknowledgeTime
						? formatAgo(timestampDate(alert.acknowledgeTime), now, localeState.current)
						: ''
				})}
			</p>
		{/if}
		{#if error}
			<p role="alert" class="text-destructive">{error}</p>
		{/if}
	</div>

	<div class="flex flex-wrap items-center sm:gap-1">
		{#if alert.canAcknowledge}
			<Button
				variant="outline"
				size="sm"
				disabled={busy}
				onclick={acknowledge}
				aria-label={m.alert_acknowledge_label({ rule: name, host: alert.hostname })}
			>
				{m.alert_acknowledge()}
			</Button>
		{/if}
		{#if onSilence}
			<Button
				size="sm"
				variant="ghost"
				class="max-sm:px-1.5"
				onclick={() => onSilence(alert)}
				aria-label={m.alert_silence_label({ rule: name, host: alert.hostname })}
			>
				{m.alert_silence()}
			</Button>
		{/if}
		<!-- V1-27: acting first; the way to the cause (history, node, charts, logs) folds out. -->
		<Button
			size="sm"
			variant="ghost"
			class="max-sm:px-1.5"
			aria-expanded={open}
			aria-controls={historyId}
			aria-label={m.alert_details_label({ rule: name, host: alert.hostname })}
			onclick={() => (open = !open)}
		>
			{m.alert_details()}
			<ChevronDown class={['transition-transform', open && 'rotate-180']} aria-hidden="true" />
		</Button>
	</div>

	<div id={historyId} class={['basis-full', !open && 'hidden']}>
		{#if open}
			<div class="flex flex-wrap items-center gap-2 border-t pt-3">
				<Button
					size="sm"
					variant="outline"
					href={resolve('/(app)/nodes/[id]', { id: alert.key?.nodeId ?? '' })}
				>
					{m.alert_open_node()}
				</Button>
				{#if fired && alert.key?.nodeId}
					<Button
						size="sm"
						variant="outline"
						href={`${resolve('/(app)/nodes/[id]', { id: alert.key.nodeId })}${chartsQuery(fired.getTime(), now.getTime(), alert.labels.category)}`}
					>
						<ChartLine aria-hidden="true" />
						{m.alert_charts_link()}
					</Button>
				{/if}
				{#if since && alert.key?.nodeId}
					<Button
						size="sm"
						variant="outline"
						href={`${resolve('/(app)/logs')}${alertLogsQuery(alert.key.nodeId, since.getTime(), now.getTime(), alert.dimensionLabels.unit)}`}
					>
						<ScrollText aria-hidden="true" />
						{m.alert_logs_link()}
					</Button>
				{/if}
			</div>
		{/if}
		{#if open && alert.key}
			<AlertTimeline
				alertKey={alert.key}
				unit={alert.unit}
				label={m.alert_history_label({ rule: name, host: alert.hostname })}
			/>
		{/if}
	</div>
</article>
