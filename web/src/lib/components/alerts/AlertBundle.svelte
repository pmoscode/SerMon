<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { timestampDate, timestampMs } from '@bufbuild/protobuf/wkt';
	import type { RuleHelp } from '#lib/alerts/rulehelp.js';
	import { edge, ruleName } from '#lib/alerts/view.js';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { formatAgo } from '#lib/format/format.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { displayText } from '#lib/logs/text.js';
	import { m } from '#lib/paraglide/messages.js';
	import AlertCard from './AlertCard.svelte';
	import AlertStateBadge from './AlertStateBadge.svelte';
	import RuleHelpTip from './RuleHelpTip.svelte';

	/**
	 * The alerts of one rule (V1.1-16): one alert is its row; several share a line that says where
	 * and since when and acknowledges them at once, their rows below. Host names are text.
	 */
	let {
		alerts,
		now,
		help,
		unfolded = false,
		onAcknowledge,
		silencer
	}: {
		/** In the order of the list, the most urgent first; never empty. */
		alerts: Alert[];
		now: Date;
		help?: RuleHelp;
		/** Shows every row, e.g. what a filter found. */
		unfolded?: boolean;
		onAcknowledge: (alerts: Alert[]) => Promise<string>;
		/** The action that silences an alert, if the caller may. */
		silencer: (alert: Alert) => ((alert: Alert) => void) | undefined;
	} = $props();

	/** So many rows are shown at once, more start folded. */
	const FEW = 3;
	const HOSTS = 3;

	// Decided once: a bundle doesn't fold itself while someone reads it.
	const startsOpen = () => alerts.length <= FEW;
	let opened = $state(startsOpen());
	let busy = $state(false);
	let error = $state('');

	const several = $derived(alerts.length > 1);
	const open = $derived(!several || unfolded || opened);
	const name = $derived(ruleName(alerts[0], localeState.current));
	const mine = $derived(alerts.filter((a) => a.canAcknowledge));
	const where = $derived.by(() => {
		const hosts = [...new Set(alerts.map((a) => displayText(a.hostname)))];
		const first = hosts.slice(0, HOSTS).join(', ');
		return hosts.length > HOSTS
			? m.alerts_bundle_more({ hosts: first, count: hosts.length - HOSTS })
			: first;
	});
	const latest = $derived(
		alerts.reduce<Alert | undefined>(
			(last, a) =>
				a.since && (!last?.since || timestampMs(a.since) > timestampMs(last.since)) ? a : last,
			undefined
		)
	);
	const summary = $derived(
		latest?.since
			? `${where} · ${m.alerts_bundle_latest({ ago: formatAgo(timestampDate(latest.since), now, localeState.current) })}`
			: where
	);
	// Not from the rule: it may have a bundle in two sections.
	const id = $props.id();

	async function acknowledge() {
		busy = true;
		error = await onAcknowledge(mine);
		busy = false;
	}
</script>

<div>
	{#if several}
		<div
			class="flex flex-wrap items-start gap-x-3 gap-y-1.5 border-l-4 px-3 py-2.5 {edge(
				alerts[0].state
			)}"
		>
			<AlertStateBadge state={alerts[0].state} class="mt-0.5 w-full shrink-0 sm:w-20" />
			<div class="flex min-w-56 flex-1 flex-col gap-0.5 text-sm">
				<h3 class="flex items-center gap-0.5 font-medium">
					<button
						type="button"
						class="flex items-center gap-1 text-left break-words"
						aria-expanded={open}
						aria-controls={id}
						disabled={unfolded}
						onclick={() => (opened = !opened)}
					>
						{name}
						<span class="font-normal text-muted-foreground">({alerts.length})</span>
						<ChevronDown
							class={['size-4 shrink-0 transition-transform', open && 'rotate-180']}
							aria-hidden="true"
						/>
					</button>
					{#if help}<RuleHelpTip {name} {help} />{/if}
				</h3>
				<p class="break-words text-muted-foreground">
					{summary}
				</p>
				{#if error}
					<p role="alert" class="text-destructive">{error}</p>
				{/if}
			</div>
			{#if mine.length > 1}
				{@const label = m.alert_acknowledge_all({ count: mine.length })}
				<Button
					variant="outline"
					size="sm"
					disabled={busy}
					aria-label="{label}: {name}"
					onclick={acknowledge}
				>
					{label}
				</Button>
			{/if}
		</div>
	{/if}
	<div {id} class={['divide-y', several && open && 'border-t sm:pl-6']}>
		{#if open}
			{#each alerts as a (`${a.key?.nodeId}|${a.key?.dimension}`)}
				<AlertCard
					alert={a}
					{now}
					{help}
					bundled={several}
					onAcknowledge={() => onAcknowledge([a])}
					onSilence={silencer(a)}
				/>
			{/each}
		{/if}
	</div>
</div>
