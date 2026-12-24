<script lang="ts">
	import { resolve } from '$app/paths';
	import { adminApi } from '#lib/api/admin.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { groupSummary, LogSettingsState } from '#lib/logsettings/state.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import NodeConfigTable from './NodeConfigTable.svelte';
	import RedactionRulesEditor from './RedactionRulesEditor.svelte';

	/**
	 * The log settings of the organization (KONZEPT §10, M3-12): who sees logs, the redaction rules
	 * and what each agent made of it; what the agents of a group send is on the group's page
	 * (V1.1-17). Every change asks for a recent re-authentication.
	 */
	const logs = new LogSettingsState();
	const data = $derived(logs.data);

	$effect(() => {
		void logs.load();
	});

	const setViewers = (see: boolean) =>
		logs.act(() => adminApi.logSettings.setViewerLogAccess({ viewersSeeLogs: see }));
	const setCommandLines = (hide: boolean) =>
		logs.act(() => adminApi.logSettings.setLiveViewCommandLines({ hideCommandLines: hide }));

	const groupNames = $derived(new Map((data?.groups ?? []).map((g) => [g.groupId, g.groupName])));
</script>

{#if logs.status === 'loading'}
	<p role="status" class="text-muted-foreground">{m.loading()}</p>
{:else if logs.status === 'error' || !data}
	<div class="flex flex-col items-start gap-2">
		<p role="alert" class="text-sm text-destructive">{logs.failure}</p>
		<Button variant="outline" size="sm" onclick={() => logs.retry()}>
			{m.retry()}
		</Button>
	</div>
{:else}
	<div class="flex max-w-4xl flex-col gap-8">
		<div class="flex items-center gap-2">
			<p class="text-sm text-muted-foreground">{m.logsettings_intro()}</p>
			<HelpTip topic="concepts/log_settings" />
		</div>
		{#if logs.failure}
			<p role="alert" class="rounded-md border border-destructive/50 p-3 text-sm text-destructive">
				{logs.failure}
			</p>
		{/if}

		<section class="flex flex-col gap-2" aria-labelledby="viewer-logs-title">
			<h2 id="viewer-logs-title" class="text-lg font-medium">{m.logsettings_viewers_title()}</h2>
			<p class="text-sm text-muted-foreground">{m.logsettings_viewers_text()}</p>
			<p class="text-sm" role="status">
				{data.viewersSeeLogs ? m.logsettings_viewers_on() : m.logsettings_viewers_off()}
			</p>
			<Button
				class="self-start"
				variant="outline"
				size="sm"
				disabled={logs.busy}
				onclick={() => setViewers(!data.viewersSeeLogs)}
			>
				{data.viewersSeeLogs ? m.logsettings_viewers_disable() : m.logsettings_viewers_enable()}
			</Button>
		</section>

		<section class="flex flex-col gap-2" aria-labelledby="cmdline-title">
			<h2 id="cmdline-title" class="text-lg font-medium">{m.logsettings_cmdline_title()}</h2>
			<p class="text-sm text-muted-foreground">{m.logsettings_cmdline_text()}</p>
			<p class="text-sm" role="status">
				{data.hideCommandLines ? m.logsettings_cmdline_hidden() : m.logsettings_cmdline_shown()}
			</p>
			<Button
				class="self-start"
				variant="outline"
				size="sm"
				disabled={logs.busy}
				onclick={() => setCommandLines(!data.hideCommandLines)}
			>
				{data.hideCommandLines ? m.logsettings_cmdline_show() : m.logsettings_cmdline_hide()}
			</Button>
		</section>

		<section class="flex flex-col gap-2" aria-labelledby="group-logs-title">
			<h2 id="group-logs-title" class="text-lg font-medium">{m.logsettings_groups_title()}</h2>
			<p class="text-sm text-muted-foreground">{m.logsettings_groups_text()}</p>
			<ul class="divide-y rounded-md border">
				{#each data.groups as g (g.groupId)}
					<li class="flex flex-wrap items-center gap-2 p-3">
						<span class="font-medium">{g.groupName}</span>
						<span class="text-sm text-muted-foreground">{groupSummary(g)}</span>
						<span class="text-xs text-muted-foreground">
							{g.custom ? m.logsettings_custom() : m.logsettings_default()}
						</span>
						<Button
							href={`${resolve('/(app)/groups/[id]', { id: g.groupId })}?tab=logs`}
							variant="outline"
							size="sm"
							class="ml-auto"
							aria-label={m.logsettings_edit({ group: g.groupName })}
						>
							{m.logsettings_edit_short()}
						</Button>
					</li>
				{/each}
			</ul>
		</section>

		{#key data.version}
			<RedactionRulesEditor
				rules={data.redactionRules.map((r) => r.pattern)}
				onSave={(rules) =>
					logs.change(() =>
						adminApi.logSettings.setRedactionRules({ rules: rules.map((pattern) => ({ pattern })) })
					)}
			/>
		{/key}

		<NodeConfigTable
			nodes={data.nodes}
			version={data.version}
			{groupNames}
			now={new Date(logs.now)}
		/>
	</div>
{/if}
