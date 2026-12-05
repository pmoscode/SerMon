<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	/**
	 * The server's version at the bottom of the navigation (V1-37); nothing while unknown. The
	 * server answers only full sessions: not while the second factor must be set up.
	 */
	let version = $state('');
	const ready = $derived(!!sessionState.current && !sessionState.secondFactorSetupRequired);
	$effect(() => {
		if (!ready || version) return;
		let gone = false;
		void import('#lib/api/system.js')
			.then((mod) => mod.serverVersion())
			.then(
				(v) => {
					if (!gone) version = v;
				},
				() => {}
			);
		return () => {
			gone = true;
		};
	});
</script>

{#if version}
	<p class="px-2 text-xs text-muted-foreground tabular-nums">
		{m.shell_version({ version })}
	</p>
{/if}
