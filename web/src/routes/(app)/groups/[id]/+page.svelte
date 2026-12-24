<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { adminError } from '#lib/admin/admin.js';
	import { adminApi } from '#lib/api/admin.js';
	import type { NodeGroup } from '#lib/api/gen/sermon/web/v1/access_pb.js';
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import GroupLogSettings from '#lib/components/logsettings/GroupLogSettings.svelte';
	import ModuleSettingsPanel from '#lib/components/modules/ModuleSettingsPanel.svelte';
	import GroupUpdatePolicy from '#lib/components/updates/GroupUpdatePolicy.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import { openingOf } from '#lib/modules/link.js';
	import { updateAddress } from '#lib/navigation/navigate.js';
	import { tabOf, withTab } from '#lib/navigation/tabs.js';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	/**
	 * Everything set for the nodes of one group (V1.1-17): the modules, what their agents send as
	 * logs and how they are updated.
	 */
	const TABS = ['modules', 'logs', 'updates'] as const;
	const tab = $derived(tabOf(page.url.searchParams, TABS));
	const id = $derived(page.params.id ?? '');
	// A suggestion ("nginx detected – enable the module?") opens the module's form (M5-07).
	const opening = $derived(openingOf(page.url.searchParams));

	let groups = $state.raw<NodeGroup[] | undefined>();
	let failure = $state('');
	const group = $derived(groups?.find((g) => g.id === id));

	async function load() {
		failure = '';
		try {
			groups = (await adminApi.access.listNodeGroups({})).groups;
		} catch (error) {
			failure = adminError(error);
		}
	}

	$effect(() => {
		if (sessionState.current?.orgAdmin) void load();
	});
</script>

<svelte:head>
	<title>{group?.name ?? m.group_title()} · SerMon</title>
</svelte:head>

{#if !sessionState.current?.orgAdmin}
	<PageHeader title={m.group_title()} topic="pages/group" />
	<p role="alert" class="text-sm">{m.admin_error_forbidden()}</p>
{:else}
	<nav aria-label={m.node_breadcrumb()} class="mb-3 text-sm text-muted-foreground">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved, with the tab -->
		<a
			href={`${resolve('/(app)/admin')}?tab=groups`}
			class="inline-flex items-center gap-1 hover:text-foreground"
		>
			<ArrowLeft class="size-4" aria-hidden="true" />
			{m.group_back()}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</nav>
	{#if failure}
		<div class="flex flex-col items-start gap-3">
			<p role="alert" class="text-destructive">{failure}</p>
			<Button variant="outline" onclick={load}>{m.retry()}</Button>
		</div>
	{:else if !groups}
		<p role="status" class="text-muted-foreground">{m.loading()}</p>
	{:else if !group}
		<PageHeader title={m.group_not_found()} />
		<p class="text-sm text-muted-foreground">{m.group_not_found_text()}</p>
	{:else}
		<PageHeader title={group.name} topic="pages/group" />
		{#key group.id}
			<Tabs.Root bind:value={() => tab, (next) => updateAddress(withTab(page.url, next, TABS))}>
				<Tabs.List aria-label={m.group_settings_of({ group: group.name })}>
					<Tabs.Trigger value="modules">{m.admin_tab_modules()}</Tabs.Trigger>
					<Tabs.Trigger value="logs">{m.admin_tab_logs()}</Tabs.Trigger>
					<Tabs.Trigger value="updates">{m.nav_updates()}</Tabs.Trigger>
				</Tabs.List>
				<Tabs.Content value="modules" class="pt-4">
					{#if tab === 'modules'}
						<ModuleSettingsPanel group={group.id} {opening} />
					{/if}
				</Tabs.Content>
				<Tabs.Content value="logs" class="pt-4">
					{#if tab === 'logs'}
						<GroupLogSettings group={group.id} />
					{/if}
				</Tabs.Content>
				<Tabs.Content value="updates" class="pt-4">
					{#if tab === 'updates'}
						<GroupUpdatePolicy group={group.id} />
					{/if}
				</Tabs.Content>
			</Tabs.Root>
		{/key}
	{/if}
{/if}
