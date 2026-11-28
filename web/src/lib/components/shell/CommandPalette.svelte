<script lang="ts">
	import CornerDownLeft from '@lucide/svelte/icons/corner-down-left';
	import FileText from '@lucide/svelte/icons/file-text';
	import Search from '@lucide/svelte/icons/search';
	import Server from '@lucide/svelte/icons/server';
	import Zap from '@lucide/svelte/icons/zap';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api } from '#lib/api/client.js';
	import type { NodeSummary } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { displayText } from '#lib/logs/text.js';
	import { rankCommands, type Command } from '#lib/navigation/commands.js';
	import { navSections, type NavItemId } from '#lib/navigation/sections.js';
	import { m } from '#lib/paraglide/messages.js';
	import { helpState } from '#lib/stores/help.svelte.js';
	import { sessionState } from '#lib/stores/session.svelte.js';
	import { isDark, themeState } from '#lib/theme/theme.svelte.js';

	/**
	 * The command palette (Ctrl/⌘+K, KONZEPT §17, V1-27): jump to a page or a node, or run an
	 * action, by typing. Loaded on the first opening; the nodes come with each opening.
	 */
	let { open = $bindable(), helpTopic }: { open: boolean; helpTopic?: string } = $props();

	let query = $state('');
	let active = $state(0);
	let nodes = $state<NodeSummary[]>([]);
	let loadFailed = $state(false);

	$effect(() => {
		if (!open) return;
		query = '';
		active = 0;
		loadFailed = false;
		api.fleet
			.getFleetSummary({})
			.then((res) => (nodes = res.nodes))
			.catch(() => (loadFailed = true));
	});

	const pageLabels: Record<NavItemId, () => string> = {
		fleet: () => m.nav_fleet(),
		alerts: () => m.nav_alerts(),
		dashboards: () => m.nav_dashboards(),
		capacity: () => m.capacity_title(),
		heatmap: () => m.heatmap_title(),
		compare: () => m.compare_title(),
		anomalies: () => m.anomalies_title(),
		logs: () => m.nav_logs(),
		security: () => m.nav_security_events(),
		updates: () => m.nav_updates(),
		notifications: () => m.nav_notifications(),
		admin: () => m.nav_admin(),
		organizations: () => m.nav_organizations()
	};

	/** The entries and what each does; the ranked list holds only the plain data. */
	const commands = $derived.by(() => {
		const list: Command[] = [];
		const run: Record<string, () => void> = {};
		const add = (c: Command, action: () => void) => {
			list.push(c);
			run[c.id] = action;
		};
		// The targets come from resolve() below: app paths only.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		const go = (href: string) => () => void goto(href);
		for (const section of navSections({
			orgAdmin: sessionState.current?.orgAdmin ?? false,
			superadmin: sessionState.current?.superadmin ?? false
		})) {
			for (const item of section.items) {
				add(
					{ id: `page:${item.id}`, kind: 'page', label: pageLabels[item.id](), hint: '' },
					go(resolve(item.route))
				);
			}
		}
		add(
			{ id: 'page:account', kind: 'page', label: m.nav_account(), hint: '' },
			go(resolve('/(app)/settings/account'))
		);
		add(
			{ id: 'page:security-settings', kind: 'page', label: m.nav_security(), hint: '' },
			go(resolve('/(app)/settings/security'))
		);
		if ((sessionState.current?.enrollGroupIds.length ?? 0) > 0) {
			add(
				{ id: 'action:add-node', kind: 'action', label: m.addnode_title(), hint: '' },
				go(resolve('/(app)/nodes/add'))
			);
		}
		if (helpTopic) {
			const topic = helpTopic;
			add({ id: 'action:help', kind: 'action', label: m.help_page(), hint: '?' }, () =>
				helpState.open(topic)
			);
		}
		const dark = isDark(themeState.current, themeState.systemDark);
		add(
			{
				id: 'action:theme',
				kind: 'action',
				label: dark ? m.command_theme_light() : m.command_theme_dark(),
				hint: m.account_theme()
			},
			() => themeState.set(dark ? 'light' : 'dark')
		);
		for (const n of nodes) {
			add(
				{
					id: `node:${n.nodeId}`,
					kind: 'node',
					// Host data: shown as text only, invisible characters made visible.
					label: displayText(n.hostname),
					hint: `${n.groupName} · ${n.osId} ${n.osVersion}`
				},
				go(resolve('/(app)/nodes/[id]', { id: n.nodeId }))
			);
		}
		return { list, run };
	});

	const results = $derived(rankCommands(query, commands.list));
	$effect(() => {
		if (active >= results.length) active = Math.max(0, results.length - 1);
	});

	function choose(c: Command | undefined) {
		if (!c) return;
		open = false;
		commands.run[c.id]?.();
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			active = results.length ? (active + 1) % results.length : 0;
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			active = results.length ? (active - 1 + results.length) % results.length : 0;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			choose(results[active]);
		}
	}

	const kindLabel = (c: Command) =>
		c.kind === 'node'
			? m.command_kind_node()
			: c.kind === 'action'
				? m.command_kind_action()
				: m.command_kind_page();
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="top-[15%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
		showCloseButton={false}
		aria-describedby="command-hint"
	>
		<Dialog.Title class="sr-only">{m.command_palette()}</Dialog.Title>
		<div class="flex items-center gap-2 border-b px-3">
			<Search class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
			<input
				type="text"
				role="combobox"
				aria-expanded="true"
				aria-controls="command-results"
				aria-activedescendant={results[active] ? `command-${active}` : undefined}
				aria-label={m.command_palette()}
				placeholder={m.command_placeholder()}
				autocomplete="off"
				spellcheck="false"
				class="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
				bind:value={query}
				oninput={() => (active = 0)}
				onkeydown={onKeydown}
			/>
		</div>
		<ul
			id="command-results"
			role="listbox"
			aria-label={m.command_results()}
			class="max-h-80 overflow-y-auto p-1"
		>
			{#each results as c, i (c.id)}
				{@const Icon = c.kind === 'node' ? Server : c.kind === 'action' ? Zap : FileText}
				<li
					id="command-{i}"
					role="option"
					aria-selected={i === active}
					class="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 aria-selected:bg-accent"
					onmousemove={() => (active = i)}
					onclick={() => choose(c)}
					onkeydown={() => {}}
				>
					<Icon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					<span class="flex min-w-0 flex-1 flex-col">
						<span class="truncate">{c.label}</span>
						{#if c.hint && c.kind === 'node'}
							<span class="truncate text-xs text-muted-foreground">{c.hint}</span>
						{/if}
					</span>
					<span class="text-xs text-muted-foreground">{kindLabel(c)}</span>
					{#if i === active}
						<CornerDownLeft class="size-3.5 text-muted-foreground" aria-hidden="true" />
					{/if}
				</li>
			{:else}
				<li class="px-3 py-6 text-center text-sm text-muted-foreground" role="presentation">
					{m.command_empty()}
				</li>
			{/each}
		</ul>
		<p id="command-hint" class="border-t px-3 py-2 text-xs text-muted-foreground">
			{loadFailed ? m.command_nodes_failed() : m.command_hint()}
		</p>
	</Dialog.Content>
</Dialog.Root>
