<script lang="ts">
	import Info from '@lucide/svelte/icons/info';
	import type { Component } from 'svelte';
	import type { RuleHelp } from '#lib/alerts/rulehelp.js';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * ⓘ next to an alert's rule (V1-29): what the alert means, its causes and what to do, from the
	 * rule; the popover loads on the first opening like HelpTip's (budget, M2-34).
	 */
	let { name, help }: { name: string; help: RuleHelp } = $props();

	type Popup = Component<
		{ name: string; help: RuleHelp; anchor: HTMLElement; open: boolean },
		object,
		'open'
	>;

	let open = $state(false);
	let anchor = $state<HTMLButtonElement | null>(null);
	let Popup = $state<Popup | undefined>();

	async function toggle() {
		Popup ??= (await import('./RuleHelpPopup.svelte')).default as Popup;
		open = !open;
	}
</script>

<button
	bind:this={anchor}
	type="button"
	class="inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
	aria-label={m.help_about({ title: name })}
	aria-haspopup="dialog"
	aria-expanded={open}
	onclick={toggle}
>
	<Info class="size-4" aria-hidden="true" />
</button>
{#if Popup && anchor}
	<Popup {name} {help} {anchor} bind:open />
{/if}
