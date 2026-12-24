<script lang="ts">
	import { timestampDate } from '@bufbuild/protobuf/wkt';
	import type { UpdatePolicy } from '#lib/api/gen/sermon/web/v1/update_policy_pb.js';
	import { updatesApi } from '#lib/api/updates.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { formatTimestamp } from '#lib/format/format.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import PolicyEditor from './PolicyEditor.svelte';

	/** The update policy of one group (M4-10) with its next window, on the group's page (V1.1-17). */
	let { group }: { group: string } = $props();

	let policy = $state.raw<UpdatePolicy | undefined>();
	let failed = $state(false);
	let saved = $state(false);

	async function load() {
		try {
			const { policies } = await updatesApi.policies.listUpdatePolicies({});
			policy = policies.find((p) => p.groupId === group);
			failed = !policy;
		} catch {
			failed = true;
		}
	}

	$effect(() => {
		void load();
	});

	async function changed() {
		await load();
		saved = true;
	}
</script>

{#if failed}
	<div class="flex flex-col items-start gap-2">
		<p role="alert" class="text-sm text-destructive">{m.error_unavailable()}</p>
		<Button variant="outline" size="sm" onclick={load}>{m.retry()}</Button>
	</div>
{:else if !policy}
	<p role="status" class="text-muted-foreground">{m.loading()}</p>
{:else}
	<div class="flex max-w-4xl flex-col gap-4">
		<p class="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
			{m.updatespage_next_window()}:
			{policy.nextWindow
				? formatTimestamp(timestampDate(policy.nextWindow).getTime() / 1000, localeState.current)
				: m.updatespage_no_window()}
			<HelpTip topic="concepts/update-policy" />
		</p>
		<!-- What is stored now, also after a reset or an import: a new policy, a new form. -->
		{#key policy}
			<PolicyEditor {policy} onsaved={changed} />
		{/key}
		<p class="text-sm" aria-live="polite">{saved ? m.policy_saved() : ''}</p>
	</div>
{/if}
