<script lang="ts">
	import type { MessageInitShape } from '@bufbuild/protobuf';
	import { adminApi } from '#lib/api/admin.js';
	import type { LogSettingsSchema } from '#lib/api/gen/sermon/web/v1/log_settings_pb.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { groupSummary, LogSettingsState } from '#lib/logsettings/state.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import GroupLogSettingsForm from './GroupLogSettingsForm.svelte';
	import NodeConfigTable from './NodeConfigTable.svelte';

	/**
	 * What the agents of one group send as logs (KONZEPT §10, V1.1-17) and what each of them made
	 * of it. Every change asks for a recent re-authentication.
	 */
	let { group: groupId }: { group: string } = $props();

	const logs = new LogSettingsState();
	const group = $derived(logs.data?.groups.find((g) => g.groupId === groupId));
	const nodes = $derived((logs.data?.nodes ?? []).filter((n) => n.groupId === groupId));
	let editing = $state(false);

	$effect(() => {
		void logs.load();
	});

	async function save(settings: MessageInitShape<typeof LogSettingsSchema>) {
		const message = await logs.change(() =>
			adminApi.logSettings.setGroupLogSettings({ groupId, settings })
		);
		if (message === '') editing = false;
		return message;
	}
</script>

{#if logs.status === 'loading'}
	<p role="status" class="text-muted-foreground">{m.loading()}</p>
{:else if logs.status === 'error' || !logs.data || !group}
	<div class="flex flex-col items-start gap-2">
		<p role="alert" class="text-sm text-destructive">{logs.failure || m.error_unavailable()}</p>
		<Button variant="outline" size="sm" onclick={() => logs.retry()}>{m.retry()}</Button>
	</div>
{:else}
	<div class="flex max-w-4xl flex-col gap-6">
		<div class="flex items-center gap-2">
			<p class="text-sm text-muted-foreground">{m.logsettings_groups_text()}</p>
			<HelpTip topic="concepts/log_settings" />
		</div>
		{#if logs.failure}
			<p role="alert" class="rounded-md border border-destructive/50 p-3 text-sm text-destructive">
				{logs.failure}
			</p>
		{/if}
		<div class="flex flex-wrap items-center gap-2 rounded-md border p-3">
			<span class="text-sm">{groupSummary(group)}</span>
			<span class="text-xs text-muted-foreground">
				{group.custom ? m.logsettings_custom() : m.logsettings_default()}
			</span>
			<div class="ml-auto flex gap-2">
				<Button
					variant="outline"
					size="sm"
					aria-expanded={editing}
					aria-label={m.logsettings_edit({ group: group.groupName })}
					onclick={() => (editing = !editing)}
				>
					{m.logsettings_edit_short()}
				</Button>
				{#if group.custom}
					<Button
						variant="ghost"
						size="sm"
						disabled={logs.busy}
						aria-label={m.logsettings_reset({ group: group.groupName })}
						onclick={() => logs.act(() => adminApi.logSettings.resetGroupLogSettings({ groupId }))}
					>
						{m.logsettings_reset_short()}
					</Button>
				{/if}
			</div>
		</div>
		{#if editing}
			<GroupLogSettingsForm {group} onSave={save} onCancel={() => (editing = false)} />
		{/if}
		<NodeConfigTable {nodes} version={logs.data.version} now={new Date(logs.now)} />
	</div>
{/if}
