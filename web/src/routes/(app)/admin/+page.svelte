<script lang="ts">
	import type { Invitation, Member, NodeGroup } from '#lib/api/gen/sermon/web/v1/access_pb.js';
	import { adminApi } from '#lib/api/admin.js';
	import { adminError } from '#lib/admin/admin.js';
	import AuditPanel from '#lib/components/admin/AuditPanel.svelte';
	import GroupsPanel from '#lib/components/admin/GroupsPanel.svelte';
	import InvitationsPanel from '#lib/components/admin/InvitationsPanel.svelte';
	import MembersPanel from '#lib/components/admin/MembersPanel.svelte';
	import QuotaPanel from '#lib/components/admin/QuotaPanel.svelte';
	import SecurityPolicyPanel from '#lib/components/admin/SecurityPolicyPanel.svelte';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import { page } from '$app/state';
	import { openingOf } from '#lib/modules/link.js';
	import { openTab } from '#lib/navigation/navigate.js';
	import { tabOf, withTab } from '#lib/navigation/tabs.js';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	let groups = $state<NodeGroup[]>([]);
	let members = $state<Member[]>([]);
	let invitations = $state<Invitation[]>([]);
	let status = $state<'loading' | 'ready'>('loading');
	// A suggestion ("nginx detected – enable the module?") opens the module's form (M5-07).
	const opening = $derived(openingOf(page.url.searchParams));
	const TABS = [
		'members',
		'invitations',
		'sso',
		'security',
		'groups',
		'modules',
		'logs',
		'quotas',
		'retention',
		'audit'
	] as const;
	type Tab = (typeof TABS)[number];
	const tab = $derived(tabOf(page.url.searchParams, TABS));
	let failure = $state('');

	async function load() {
		failure = '';
		try {
			const [g, mem, inv] = await Promise.all([
				adminApi.access.listNodeGroups({}),
				adminApi.access.listMembers({}),
				adminApi.access.listInvitations({})
			]);
			groups = g.groups;
			members = mem.members;
			invitations = inv.invitations;
		} catch (error) {
			failure = adminError(error);
		} finally {
			status = 'ready';
		}
	}

	$effect(() => {
		if (sessionState.current?.orgAdmin) void load();
	});

	/** The areas of the page in groups (V1-27). */
	const areas: {
		id: string;
		label: () => string;
		tabs: { value: Tab; label: () => string }[];
	}[] = [
		{
			id: 'access',
			label: () => m.admin_area_access(),
			tabs: [
				{ value: 'members', label: () => m.admin_tab_members() },
				{ value: 'invitations', label: () => m.admin_tab_invitations() },
				{ value: 'sso', label: () => m.admin_tab_sso() },
				{ value: 'security', label: () => m.admin_tab_security() }
			]
		},
		{
			id: 'structure',
			label: () => m.admin_area_structure(),
			tabs: [
				{ value: 'groups', label: () => m.admin_tab_groups() },
				{ value: 'modules', label: () => m.admin_tab_modules() }
			]
		},
		{
			id: 'data',
			label: () => m.admin_area_data(),
			tabs: [
				{ value: 'logs', label: () => m.admin_tab_logs() },
				{ value: 'quotas', label: () => m.admin_tab_quotas() },
				{ value: 'retention', label: () => m.admin_tab_retention() }
			]
		},
		{
			id: 'evidence',
			label: () => m.admin_area_evidence(),
			tabs: [{ value: 'audit', label: () => m.admin_tab_audit() }]
		}
	];
</script>

<svelte:head>
	<title>{m.admin_title()} · SerMon</title>
</svelte:head>

<div class="mb-6 flex items-center gap-2">
	<h1 class="text-2xl font-semibold tracking-tight">{m.admin_title()}</h1>
	<HelpTip topic="pages/admin" />
</div>

{#if !sessionState.current?.orgAdmin}
	<p role="alert" class="text-sm">{m.admin_error_forbidden()}</p>
{:else if status === 'loading'}
	<p role="status" class="text-muted-foreground">{m.loading()}</p>
{:else}
	{#if failure}
		<p
			role="alert"
			class="mb-4 rounded-md border border-destructive/50 p-3 text-sm text-destructive"
		>
			{failure}
		</p>
	{/if}
	<!-- Ten areas in four groups, from who has access down to the evidence (V1-27). -->
	<Tabs.Root
		bind:value={() => tab, (next) => openTab(withTab(page.url, next, TABS))}
		orientation="vertical"
		class="grid items-start gap-6 lg:grid-cols-[12rem_minmax(0,1fr)]"
	>
		<Tabs.List
			aria-label={m.admin_title()}
			variant="line"
			class="w-full flex-wrap items-stretch gap-0.5 lg:sticky lg:top-16"
		>
			{#each areas as area (area.id)}
				<span
					class="px-2 pt-3 pb-1 text-[0.7rem] font-semibold tracking-wider text-muted-foreground uppercase first:pt-0"
					aria-hidden="true"
				>
					{area.label()}
				</span>
				{#each area.tabs as t (t.value)}
					<Tabs.Trigger value={t.value} class="flex-none justify-start">{t.label()}</Tabs.Trigger>
				{/each}
			{/each}
		</Tabs.List>
		<div class="min-w-0">
			<Tabs.Content value="members" class="pt-0">
				<MembersPanel {members} {groups} onChange={load} />
			</Tabs.Content>
			<Tabs.Content value="invitations" class="pt-0">
				<InvitationsPanel {invitations} {groups} onChange={load} />
			</Tabs.Content>
			<Tabs.Content value="groups" class="pt-0">
				<GroupsPanel {groups} onChange={load} />
			</Tabs.Content>
			<Tabs.Content value="security" class="pt-0"><SecurityPolicyPanel /></Tabs.Content>
			<!-- Loaded on demand like the log settings (budget). -->
			<Tabs.Content value="sso" class="pt-0">
				{#if tab === 'sso'}
					{#await import('#lib/components/admin/OidcMappingsPanel.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: OidcMappingsPanel }}
						<OidcMappingsPanel {groups} />
					{/await}
				{/if}
			</Tabs.Content>
			<!-- Loaded on demand: the log settings are not part of the page's first load (budget). -->
			<Tabs.Content value="logs" class="pt-0">
				{#if tab === 'logs'}
					{#await import('#lib/components/logsettings/LogSettingsPanel.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: LogSettingsPanel }}
						<LogSettingsPanel />
					{/await}
				{/if}
			</Tabs.Content>
			<!-- Loaded on demand like the log settings (budget). -->
			<Tabs.Content value="modules" class="pt-0">
				{#if tab === 'modules'}
					{#await import('#lib/components/modules/ModuleSettingsPanel.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: ModuleSettingsPanel }}
						<ModuleSettingsPanel {opening} />
					{/await}
				{/if}
			</Tabs.Content>
			<Tabs.Content value="quotas" class="pt-0"><QuotaPanel /></Tabs.Content>
			<!-- Loaded on demand (budget, M5-30). -->
			<Tabs.Content value="retention" class="pt-0">
				{#if tab === 'retention'}
					{#await import('#lib/components/admin/RetentionPanel.svelte')}
						<p role="status" class="text-muted-foreground">{m.loading()}</p>
					{:then { default: RetentionPanel }}
						<RetentionPanel />
					{/await}
				{/if}
			</Tabs.Content>
			<Tabs.Content value="audit" class="pt-0"><AuditPanel {members} /></Tabs.Content>
		</div>
	</Tabs.Root>
{/if}
