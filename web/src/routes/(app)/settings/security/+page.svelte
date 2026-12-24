<script lang="ts">
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import { page } from '$app/state';
	import PasskeySettings from '#lib/components/security/PasskeySettings.svelte';
	import SsoIdentities from '#lib/components/security/SsoIdentities.svelte';
	import TwoFactorSettings from '#lib/components/security/TwoFactorSettings.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';
</script>

<svelte:head>
	<title>{m.security_title()} · SerMon</title>
</svelte:head>

<PageHeader title={m.security_title()} topic="pages/security" />

{#if sessionState.secondFactorSetupRequired}
	<p role="alert" class="mb-4 max-w-2xl rounded-md border border-warning-solid/50 p-3 text-sm">
		{m.security_setup_required_notice()}
	</p>
{/if}

<div class="flex flex-col gap-6">
	<TwoFactorSettings />
	<PasskeySettings />
	<SsoIdentities taken={page.url.searchParams.get('sso') === 'taken'} />
</div>
