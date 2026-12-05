<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	/**
	 * The server's version at the bottom of the navigation (V1-37); nothing while unknown. The
	 * server answers only full sessions: not while the second factor must be set up. It loads
	 * `delay` ms after the first paint, like the count of open alerts: not part of the first load
	 * of a page (budget, M2-34).
	 */
	let { delay = 1500 }: { delay?: number } = $props();
	let version = $state('');
	const ready = $derived(!!sessionState.current && !sessionState.secondFactorSetupRequired);
	$effect(() => {
		if (!ready || version) return;
		let gone = false;
		const timer = setTimeout(() => {
			void import('#lib/api/system.js')
				.then((mod) => mod.serverVersion())
				.then(
					(v) => {
						if (!gone) version = v;
					},
					() => {}
				);
		}, delay);
		return () => {
			gone = true;
			clearTimeout(timer);
		};
	});
</script>

{#if version}
	<p class="px-2 text-xs text-muted-foreground tabular-nums">
		{m.shell_version({ version })}
	</p>
{/if}
