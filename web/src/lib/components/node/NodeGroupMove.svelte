<script lang="ts">
	import FolderInput from '@lucide/svelte/icons/folder-input';
	import { api, Code, codeOf } from '#lib/api/client.js';
	import type { NodeGroup } from '#lib/api/gen/sermon/web/v1/access_pb.js';
	import type { Node } from '#lib/api/gen/sermon/web/v1/node_pb.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { notifyError } from '#lib/notify/notify.js';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';
	import { withStepUp } from '#lib/stores/stepup.svelte.js';

	/**
	 * The node's group and, for admins of it and of another group, moving it there (V1-26): a
	 * group picker, a warning what changes and the step-up.
	 */
	let { node, onchange }: { node: Node; onchange: () => void } = $props();

	const id = $props.id();
	const rights = $derived(sessionState.current?.moveGroupIds ?? []);
	const may = (group: string) => rights.includes('*') || rights.includes(group);
	const allowed = $derived(may(node.groupId) && !node.deletionDueAt);

	let open = $state(false);
	let groups = $state<NodeGroup[] | undefined>();
	let target = $state('');
	let busy = $state(false);
	let failure = $state('');
	let done = $state('');
	const choices = $derived((groups ?? []).filter((g) => g.id !== node.groupId && may(g.id)));

	async function start() {
		open = true;
		failure = '';
		done = '';
		if (groups) return;
		try {
			// The groups are only needed here: the administration's clients load on demand.
			const { adminApi } = await import('#lib/api/admin.js');
			groups = (await adminApi.access.listNodeGroups({})).groups;
			target = choices[0]?.id ?? '';
		} catch (error) {
			failure = notifyError(error);
		}
	}

	async function move() {
		const name = choices.find((g) => g.id === target)?.name ?? '';
		busy = true;
		failure = '';
		try {
			await withStepUp(() => api.node.moveNode({ nodeId: node.id, groupId: target }));
			done = m.nodemove_done({ group: name });
			open = false;
			groups = undefined;
			onchange();
		} catch (error) {
			failure =
				codeOf(error) === Code.FailedPrecondition && notifyError(error) !== ''
					? m.nodemove_error_busy()
					: notifyError(error);
		} finally {
			busy = false;
		}
	}
</script>

<section class="flex flex-col gap-3 rounded-lg border bg-card p-4" aria-labelledby="{id}-title">
	<h2 id="{id}-title" class="flex items-center gap-1 text-lg font-medium">
		{m.nodemove_title()}
		<HelpTip topic="concepts/node-move" />
	</h2>

	<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
		<dt class="text-muted-foreground">{m.nodemove_current()}</dt>
		<dd>{node.groupName}</dd>
	</dl>

	{#if allowed}
		{#if !open}
			<div>
				<Button variant="outline" size="sm" onclick={start}>
					<FolderInput aria-hidden="true" />
					{m.nodemove_start()}
				</Button>
			</div>
		{:else}
			<div class="flex flex-col items-start gap-2 rounded-md border p-3 text-sm">
				{#if groups === undefined}
					{#if !failure}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{/if}
				{:else if choices.length === 0}
					<p>{m.nodemove_none()}</p>
				{:else}
					<label for="{id}-group">{m.nodemove_target()}</label>
					<select
						id="{id}-group"
						class="h-9 rounded-md border border-input bg-background px-2 text-sm"
						bind:value={target}
					>
						{#each choices as g (g.id)}
							<option value={g.id}>{g.name}</option>
						{/each}
					</select>
					<p>{m.nodemove_warning()}</p>
				{/if}
				<div class="flex flex-wrap gap-2">
					{#if choices.length > 0}
						<Button size="sm" disabled={busy || !target} onclick={move}>
							{m.nodemove_confirm()}
						</Button>
					{/if}
					<Button variant="ghost" size="sm" onclick={() => (open = false)}>
						{m.nodemove_cancel()}
					</Button>
				</div>
			</div>
		{/if}
	{/if}

	{#if done}
		<p class="text-sm" aria-live="polite">{done}</p>
	{/if}
	{#if failure}
		<p role="alert" class="text-sm text-destructive">{failure}</p>
	{/if}
</section>
