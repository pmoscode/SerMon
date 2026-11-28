<script lang="ts">
	import type { RuleHelp } from '#lib/alerts/rulehelp.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { m } from '#lib/paraglide/messages.js';
	import { helpState } from '#lib/stores/help.svelte.js';

	/**
	 * The popover of a RuleHelpTip (V1-29), loaded on its first opening. The rule's help is text
	 * only: the admins of an organization write their own rules. The metric's help comes from the
	 * help texts of the repository.
	 */
	let {
		name,
		help,
		anchor,
		open = $bindable()
	}: { name: string; help: RuleHelp; anchor: HTMLElement; open: boolean } = $props();

	const text = $derived(
		(localeState.current === 'de' ? help.help.de : help.help.en) || help.help.en || help.help.de
	);
	const topic = $derived(help.metric ? `metrics/${help.metric}` : undefined);
	$effect(() => {
		if (topic) void helpState.load(localeState.current);
	});
	const metric = $derived(topic ? helpState.get(topic) : undefined);

	function openMetric() {
		if (!topic) return;
		open = false;
		helpState.open(topic);
	}
</script>

<Popover.Root bind:open>
	<Popover.Content
		role="dialog"
		aria-label={m.help_about({ title: name })}
		class="w-96 max-w-[calc(100vw-2rem)] gap-2"
		customAnchor={anchor}
		onInteractOutside={(event) => {
			// The button toggles itself; a click on it is no click outside.
			if (anchor.contains(event.target as Node)) event.preventDefault();
		}}
		onCloseAutoFocus={(event) => {
			event.preventDefault();
			anchor.focus();
		}}
	>
		<p class="font-medium">{name}</p>
		<p class="text-sm whitespace-pre-line text-muted-foreground">{text}</p>
		{#if metric && topic}
			<Button
				variant="link"
				size="sm"
				class="h-auto self-start px-0 text-left whitespace-normal"
				onclick={openMetric}
			>
				{m.alert_help_metric({ metric: metric.title })}
			</Button>
		{/if}
	</Popover.Content>
</Popover.Root>
