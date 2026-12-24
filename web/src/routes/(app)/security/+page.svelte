<script lang="ts">
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import SecurityDashboard from '#lib/components/securityevents/SecurityDashboard.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import {
		parseSecurityFilter,
		securityFilterParams,
		type SecurityFilter
	} from '#lib/security/filter.js';

	/** The filter lives in the URL: views can be shared and node pages link into it. */
	const filter = $derived(parseSecurityFilter(new URLSearchParams(page.url.search)));

	function apply(next: SecurityFilter) {
		const query = securityFilterParams(next).toString();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() with the query of the filter
		void goto(`${resolve('/(app)/security')}${query ? `?${query}` : ''}`, { reset: false });
	}
</script>

<svelte:head>
	<title>{m.secdash_title()} · SerMon</title>
</svelte:head>

<PageHeader title={m.secdash_title()} topic="pages/security_events" />

<SecurityDashboard {filter} onFilter={apply} />
