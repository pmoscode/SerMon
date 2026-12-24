<script lang="ts" module>
	import { type VariantProps, tv } from 'tailwind-variants/lite';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	export const buttonVariants = tv({
		base: "focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 rounded-md border border-transparent bg-clip-padding text-sm font-medium focus-visible:ring-3 aria-invalid:ring-3 active:not-aria-[haspopup]:translate-y-px [&_svg:not([class*='size-'])]:size-4 group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap transition-all outline-none select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
		variants: {
			variant: {
				default: 'bg-primary text-primary-foreground hover:bg-primary/90',
				outline:
					'border-border bg-background hover:bg-muted hover:text-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50 aria-expanded:bg-muted aria-expanded:text-foreground shadow-xs aria-pressed:border-primary/40 aria-pressed:bg-accent aria-pressed:text-accent-foreground',
				secondary:
					'bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground',
				ghost:
					'hover:bg-muted hover:text-foreground dark:hover:bg-muted/50 aria-expanded:bg-muted aria-expanded:text-foreground aria-pressed:border-primary/40 aria-pressed:bg-accent aria-pressed:text-accent-foreground aria-[current=page]:border-primary/40 aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground',
				/* The first click of deleting something in a list; the confirmation is "destructive". */
				'ghost-destructive':
					'text-destructive hover:bg-destructive/10 dark:hover:bg-destructive/15',
				destructive:
					'bg-destructive/10 hover:bg-destructive/15 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/15 text-destructive focus-visible:border-destructive/40 dark:hover:bg-destructive/20',
				link: 'text-primary underline-offset-4 hover:underline'
			},
			size: {
				default:
					'h-9 gap-1.5 px-2.5 in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
				xs: "h-6 gap-1 rounded-[min(var(--radius-md),8px)] px-2 text-xs in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
				sm: 'h-8 gap-1 rounded-[min(var(--radius-md),10px)] px-2.5 in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5',
				lg: 'h-10 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
				icon: 'size-9',
				'icon-xs':
					"size-6 rounded-[min(var(--radius-md),8px)] in-data-[slot=button-group]:rounded-md [&_svg:not([class*='size-'])]:size-3",
				'icon-sm':
					'size-8 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-md',
				'icon-lg': 'size-10'
			}
		},
		defaultVariants: {
			variant: 'default',
			size: 'default'
		}
	});

	export type ButtonVariant = VariantProps<typeof buttonVariants>['variant'];
	export type ButtonSize = VariantProps<typeof buttonVariants>['size'];

	export type ButtonProps = WithElementRef<HTMLButtonAttributes> &
		WithElementRef<HTMLAnchorAttributes> & {
			variant?: ButtonVariant;
			size?: ButtonSize;
			/**
			 * The button's action runs: spinner, disabled, aria-busy (V1.1-10). A click handler that
			 * returns a promise makes the button busy on its own until the promise settles.
			 */
			busy?: boolean;
		};
</script>

<script lang="ts">
	let {
		class: className,
		variant = 'default',
		size = 'default',
		ref = $bindable(null),
		href = undefined,
		type = 'button',
		disabled,
		busy = false,
		onclick,
		children,
		...restProps
	}: ButtonProps = $props();

	let running = $state(0);
	const shown = $derived(busy || running > 0);
	const off = $derived(Boolean(disabled) || shown);
	// The spinner takes the place of the button's own icons.
	const busyIcons = "[&_svg:not([data-slot='spinner'])]:hidden";

	// Typed for both elements: the handler of the props is called with the event of the one rendered.
	function click(event: MouseEvent & { currentTarget: EventTarget & HTMLElement }): void {
		const result: unknown = (onclick as ((e: typeof event) => unknown) | null | undefined)?.(event);
		if (result instanceof Promise) {
			running += 1;
			// The handler's own code reports its errors; here only the busy state ends.
			const done = () => (running -= 1);
			result.then(done, done);
		}
	}
</script>

{#snippet content()}
	{#if shown}
		<LoaderCircle
			data-slot="spinner"
			class="animate-spin motion-reduce:animate-none"
			aria-hidden="true"
		/>
	{/if}
	{@render children?.()}
{/snippet}

{#if href}
	<a
		bind:this={ref}
		data-slot="button"
		class={cn(buttonVariants({ variant, size }), shown && busyIcons, className)}
		href={off ? undefined : href}
		aria-disabled={off}
		aria-busy={shown || undefined}
		onclick={onclick ? click : undefined}
		role={off ? 'link' : undefined}
		tabindex={off ? -1 : undefined}
		{...restProps}
	>
		{@render content()}
	</a>
{:else}
	<button
		bind:this={ref}
		data-slot="button"
		class={cn(buttonVariants({ variant, size }), shown && busyIcons, className)}
		{type}
		disabled={off}
		aria-busy={shown || undefined}
		onclick={onclick ? click : undefined}
		{...restProps}
	>
		{@render content()}
	</button>
{/if}
