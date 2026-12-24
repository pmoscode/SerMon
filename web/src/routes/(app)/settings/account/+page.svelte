<script lang="ts">
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import AccountSettings from '#lib/components/account/AccountSettings.svelte';
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head>
	<title>{m.account_title()} · SerMon</title>
</svelte:head>

<PageHeader title={m.account_title()} topic="pages/account" />

<AccountSettings />
