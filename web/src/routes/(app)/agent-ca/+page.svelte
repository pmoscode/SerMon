<script lang="ts">
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import AgentCARollover from '#lib/components/agentca/AgentCARollover.svelte';
	import InstanceTabs from '#lib/components/shell/InstanceTabs.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	/** The agent CA of the instance, for superadmins (V1-19). */
</script>

<svelte:head>
	<title>{m.agentca_title()} · SerMon</title>
</svelte:head>

<InstanceTabs />

<PageHeader title={m.agentca_title()} topic="pages/agent_ca" />

{#if !sessionState.current?.superadmin}
	<p role="alert" class="text-sm">{m.orgs_forbidden()}</p>
{:else}
	<AgentCARollover />
{/if}
