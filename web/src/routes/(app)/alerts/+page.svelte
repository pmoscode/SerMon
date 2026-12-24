<script lang="ts">
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import AlertsView from '#lib/components/alerts/AlertsView.svelte';
	import { ALERT_FILTERS } from '#lib/alerts/view.js';
	import SilencesPanel, { type SilenceDraft } from '#lib/components/alerts/SilencesPanel.svelte';
	import RulesPanel from '#lib/components/rules/RulesPanel.svelte';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import { page } from '$app/state';
	import { updateAddress } from '#lib/navigation/navigate.js';
	import { tabOf, withTab } from '#lib/navigation/tabs.js';
	import { m } from '#lib/paraglide/messages.js';

	// The filters of the active alerts stay while another tab is open.
	const TABS = ['alerts', 'silences', 'rules', 'statistics'] as const;
	const tab = $derived(tabOf(page.url.searchParams, TABS));
	const show = (next: string) => updateAddress(withTab(page.url, next, TABS, ALERT_FILTERS));
	let draft = $state<SilenceDraft | undefined>(undefined);

	/** "Mute" on an alert opens a silence for its rule on its node. */
	function silence(a: Alert) {
		draft = { groupIds: [a.groupId], nodeIds: [a.key?.nodeId ?? ''], rules: [a.key?.ruleId ?? ''] };
		show('silences');
	}
</script>

<svelte:head>
	<title>{m.alerts_title()} · SerMon</title>
</svelte:head>

<PageHeader title={m.alerts_title()} topic="pages/alerts" />

<Tabs.Root bind:value={() => tab, show}>
	<Tabs.List aria-label={m.alerts_title()}>
		<Tabs.Trigger value="alerts">{m.alerts_tab_active()}</Tabs.Trigger>
		<Tabs.Trigger value="silences">{m.alerts_tab_silences()}</Tabs.Trigger>
		<Tabs.Trigger value="rules">{m.alerts_tab_rules()}</Tabs.Trigger>
		<Tabs.Trigger value="statistics">{m.alerts_tab_statistics()}</Tabs.Trigger>
	</Tabs.List>
	<Tabs.Content value="alerts" class="pt-4"><AlertsView onSilence={silence} /></Tabs.Content>
	<Tabs.Content value="silences" class="pt-4"><SilencesPanel {draft} /></Tabs.Content>
	<Tabs.Content value="rules" class="pt-4"><RulesPanel /></Tabs.Content>
	<!-- Loaded on demand: the statistics are not part of the page's first load (budget). -->
	<Tabs.Content value="statistics" class="pt-4">
		{#if tab === 'statistics'}
			{#await import('#lib/components/alerts/AlertStatistics.svelte')}
				<p role="status" class="text-muted-foreground">{m.loading()}</p>
			{:then { default: AlertStatistics }}
				<AlertStatistics />
			{/await}
		{/if}
	</Tabs.Content>
</Tabs.Root>
