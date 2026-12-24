<script lang="ts">
	import type { Snippet } from 'svelte';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { cn } from '#lib/utils.js';

	/**
	 * A section of a page (V1.1-12): a heading with its help and actions, then the content.
	 * `card` sets it off as a card; `plain` for content that brings its own borders (tables,
	 * lists, tiles), divided by a line under the heading.
	 */
	let {
		title,
		topic,
		level = 2,
		variant = 'card',
		landmark = true,
		description,
		meta,
		actions,
		children,
		class: className
	}: {
		title: string;
		/** Help topic of the ⓘ next to the heading. */
		topic?: string;
		level?: 2 | 3;
		variant?: 'card' | 'plain';
		/** Off when the content is a landmark of the same name already (a named list). */
		landmark?: boolean;
		description?: string;
		/** Next to the heading, e.g. a count or a refresh hint. */
		meta?: Snippet;
		/** At the end of the heading row. */
		actions?: Snippet;
		children: Snippet;
		class?: string;
	} = $props();
	const id = $props.id();
</script>

<svelte:element
	this={landmark ? 'section' : 'div'}
	role={landmark ? undefined : 'group'}
	aria-labelledby="{id}-title"
	data-variant={variant}
	class={cn(
		'flex min-w-0 flex-col gap-4',
		variant === 'card' && 'rounded-lg border bg-card p-4',
		className
	)}
>
	<div
		class={cn(
			'flex flex-wrap items-center gap-x-3 gap-y-2',
			variant === 'plain' && 'border-b pb-2'
		)}
	>
		<svelte:element
			this={`h${level}`}
			class={cn('flex items-center gap-1 font-medium', level === 2 ? 'text-lg' : 'text-base')}
		>
			<!-- The name of the section: the title without the help button. -->
			<span id="{id}-title">{title}</span>
			{#if topic}<HelpTip {topic} />{/if}
		</svelte:element>
		{@render meta?.()}
		{#if actions}
			<div class="ml-auto flex flex-wrap items-center gap-2">{@render actions()}</div>
		{/if}
	</div>
	{#if description}
		<p class="-mt-2 text-sm text-muted-foreground">{description}</p>
	{/if}
	{@render children()}
</svelte:element>
