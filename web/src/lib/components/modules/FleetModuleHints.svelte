<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import { resolve } from '$app/paths';
	import { modulesApi } from '#lib/api/modules.js';
	import type { NodeModuleHint } from '#lib/api/gen/sermon/web/v1/module_pb.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { displayText } from '#lib/logs/text.js';
	import { moduleLabel } from '#lib/modules/labels.js';
	import { enableQuery } from '#lib/modules/link.js';
	import { modulesError } from '#lib/modules/text.js';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	/**
	 * The fleet's open suggestions (ADR 0039, M5-07): "nginx detected on web-01 – enable the
	 * module?" for modules a node's agent found and its group doesn't run. Nothing while there are
	 * none or they can't be loaded (the fleet stays as it is). Admins dismiss a suggestion for the
	 * node's group (V1-25): it goes for every node of the group. Folded to one line until opened
	 * (V1-27): a suggestion is no problem.
	 */
	const SHOWN = 5;
	let hints = $state.raw<NodeModuleHint[]>([]);
	let busy = $state(false);
	let failure = $state('');
	let open = $state(false);
	// "web-01: Apache httpd, nginx …" – the hosts and what was found, in the folded line.
	const summary = $derived(
		[...new Set(hints.map((h) => displayText(h.hostname)))].slice(0, 3).join(', ')
	);

	async function dismiss(h: NodeModuleHint) {
		const moduleId = h.hint?.moduleId ?? '';
		busy = true;
		try {
			await modulesApi.modules.setModuleHintDismissed({
				groupId: h.groupId,
				moduleId,
				dismissed: true
			});
			hints = hints.filter((o) => o.groupId !== h.groupId || o.hint?.moduleId !== moduleId);
			failure = '';
		} catch (error) {
			failure = modulesError(error);
		}
		busy = false;
	}

	$effect(() => {
		modulesApi.modules
			.listModuleHints({})
			.then((res) => (hints = res.hints))
			.catch(() => (hints = []));
	});
</script>

{#if hints.length > 0}
	<section
		class="flex flex-col gap-2 rounded-md border border-l-4 border-l-primary bg-card px-3 py-2"
		aria-labelledby="module-hints-title"
	>
		<div class="flex flex-wrap items-center gap-2 text-sm">
			<h2 id="module-hints-title" class="flex items-center gap-2 font-medium">
				<Lightbulb class="size-4" aria-hidden="true" />
				{m.modules_hints_title()}
				<span class="font-normal text-muted-foreground">({hints.length})</span>
			</h2>
			<HelpTip topic="concepts/modules" />
			{#if !open}
				<span class="truncate text-muted-foreground">{summary}</span>
			{/if}
			<Button
				variant="ghost"
				size="sm"
				class="ml-auto h-7"
				aria-expanded={open}
				aria-controls="module-hints-list"
				onclick={() => (open = !open)}
			>
				{open ? m.modules_hints_hide() : m.modules_hints_show()}
				<ChevronDown class={['transition-transform', open && 'rotate-180']} aria-hidden="true" />
			</Button>
		</div>
		{#if open}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- resolve() with the query of the form -->
			<ul id="module-hints-list" class="flex flex-col gap-1 text-sm">
				{#each hints.slice(0, SHOWN) as h (h.nodeId + h.hint?.moduleId)}
					<li class="flex flex-wrap items-center gap-2" data-testid="fleet-module-hint">
						<span>
							{m.modules_hint_on({
								module: moduleLabel(h.hint?.moduleId ?? ''),
								host: displayText(h.hostname)
							})}
						</span>
						{#if sessionState.current?.orgAdmin}
							<a
								class="text-primary underline-offset-2 hover:underline"
								href={`${resolve('/(app)/groups/[id]', { id: h.groupId })}?${enableQuery(h.hint?.moduleId ?? '', h.hint?.suggestedConfigJson)}`}
							>
								{m.modules_hint_enable()}
							</a>
							<Button
								variant="ghost"
								size="sm"
								class="h-auto px-1 py-0"
								disabled={busy}
								aria-label={m.modules_hint_dismiss_host({
									module: moduleLabel(h.hint?.moduleId ?? ''),
									host: displayText(h.hostname)
								})}
								onclick={() => dismiss(h)}
							>
								{m.modules_hint_dismiss()}
							</Button>
						{:else}
							<a
								class="text-primary underline-offset-2 hover:underline"
								href={`${resolve('/(app)/nodes/[id]', { id: h.nodeId })}?tab=modules`}
							>
								{displayText(h.hostname)}
							</a>
						{/if}
					</li>
				{/each}
			</ul>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{#if failure}
				<p role="alert" class="text-sm text-destructive">{failure}</p>
			{/if}
			{#if hints.length > SHOWN}
				<p class="text-xs">
					{m.modules_hints_more({ count: hints.length - SHOWN })}
				</p>
			{/if}
		{/if}
	</section>
{/if}
