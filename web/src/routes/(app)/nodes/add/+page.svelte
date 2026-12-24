<script lang="ts">
	import PageHeader from '#lib/components/layout/PageHeader.svelte';
	import AddNode from '#lib/components/admin/AddNode.svelte';
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head>
	<title>{m.addnode_title()} · SerMon</title>
</svelte:head>

<PageHeader title={m.addnode_title()} topic="pages/add_node" />

<AddNode />
