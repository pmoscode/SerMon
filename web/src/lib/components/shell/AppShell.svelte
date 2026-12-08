<script lang="ts">
	import CircleQuestionMark from '@lucide/svelte/icons/circle-question-mark';
	import Menu from '@lucide/svelte/icons/menu';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { untrack, type Component, type Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.js';
	import { pageHelp } from '#lib/help/pages.js';
	import { m } from '#lib/paraglide/messages.js';
	import { helpState } from '#lib/stores/help.svelte.js';
	import { sessionState } from '#lib/stores/session.svelte.js';
	import { stepUpState } from '#lib/stores/stepup.svelte.js';
	import OrgSwitcher from './OrgSwitcher.svelte';
	import AccountMenu from './AccountMenu.svelte';
	import InstanceHealth from './InstanceHealth.svelte';
	import SideNav from './SideNav.svelte';
	import ServerVersion from './ServerVersion.svelte';

	let { children, onLogout }: { children: Snippet; onLogout: () => void } = $props();

	// The step-up dialog (passkeys, provider) loads when a sensitive action asks for it first and
	// stays for the next ones: it is not part of the first load of every page (M5-24).
	let stepUpWanted = $state(false);
	$effect(() => {
		if (stepUpState.open) stepUpWanted = true;
	});

	// The help panel (a sheet) likewise loads when help is opened first and stays, so it can close
	// with its transition.
	let helpWanted = $state(false);
	$effect(() => {
		if (helpState.topic !== undefined) helpWanted = true;
	});

	// The open alerts for the count in the navigation (V1-27), after the first paint (budget).
	type Open = (typeof import('#lib/alerts/live.js'))['openAlerts'];
	let openAlerts = $state<Open | undefined>();
	const openCount = $derived(openAlerts?.open.length ?? 0);
	$effect(() => {
		let stop: (() => void) | undefined;
		let gone = false;
		const timer = setTimeout(() => {
			void import('#lib/alerts/live.js').then((mod) => {
				if (gone) return;
				stop = mod.openAlerts.use();
				openAlerts = mod.openAlerts;
			});
		}, 1500);
		return () => {
			gone = true;
			clearTimeout(timer);
			stop?.();
		};
	});

	// Another organization: its alerts at once, not after the next refresh.
	$effect(() => {
		void sessionState.current?.activeOrganizationId;
		untrack(() => {
			if (openAlerts) {
				openAlerts.alerts = [];
				void openAlerts.load();
			}
		});
	});

	// The command palette (Ctrl/⌘+K, V1-27) loads on its first opening.
	type Palette = Component<{ open: boolean; helpTopic?: string }, object, 'open'>;
	let Palette = $state<Palette | undefined>();
	let paletteOpen = $state(false);
	async function openPalette() {
		Palette ??= (await import('./CommandPalette.svelte')).default as Palette;
		paletteOpen = true;
	}

	// The navigation as a panel below lg (tablet, phone).
	let menuOpen = $derived.by(() => {
		void page.url.pathname;
		return false;
	});

	const name = $derived(sessionState.current?.displayName || sessionState.current?.email || '');
	const helpTopic = $derived(page.route.id ? pageHelp[page.route.id] : undefined);
	const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

	/** "?" opens the help of the page (KONZEPT §17), Ctrl/⌘+K the palette; "?" not while typing. */
	function onKeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			void openPalette();
			return;
		}
		if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey || !helpTopic) return;
		const target = event.target as HTMLElement | null;
		if (
			target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
		)
			return;
		event.preventDefault();
		helpState.open(helpTopic);
	}
</script>

<svelte:window onkeydown={onKeydown} />

<a
	href="#content"
	class="sr-only z-50 rounded-md bg-background px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
>
	{m.shell_skip_to_content()}
</a>

<div class="min-h-screen lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
	<aside
		class="sticky top-0 hidden h-screen flex-col gap-4 overflow-y-auto border-r bg-muted/30 px-3 py-4 lg:flex"
	>
		<a href={resolve('/(app)/fleet')} class="px-2 text-lg font-semibold tracking-tight">SerMon</a>
		<div class="px-2"><OrgSwitcher /></div>
		<SideNav badges={{ alerts: openCount }} />
		<div class="mt-auto"><ServerVersion /></div>
	</aside>

	<div class="flex min-w-0 flex-col">
		<header class="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
			<div class="flex items-center gap-2 px-4 py-2">
				<Button
					variant="ghost"
					size="icon-sm"
					class="lg:hidden"
					aria-expanded={menuOpen}
					aria-controls="mobile-nav"
					aria-label={m.shell_menu()}
					onclick={() => (menuOpen = !menuOpen)}
				>
					{#if menuOpen}<X aria-hidden="true" />{:else}<Menu aria-hidden="true" />{/if}
				</Button>
				<a href={resolve('/(app)/fleet')} class="font-semibold tracking-tight lg:hidden">SerMon</a>
				<Button
					variant="outline"
					size="sm"
					class="ml-auto w-full max-w-xs justify-start text-muted-foreground sm:ml-0"
					aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
					onclick={openPalette}
				>
					<Search aria-hidden="true" />
					<span class="truncate">{m.command_open()}</span>
					<kbd class="ml-auto hidden font-mono text-xs sm:inline">{mac ? '⌘' : 'Ctrl'} K</kbd>
				</Button>
				<div class="flex items-center gap-1 sm:ml-auto">
					{#if helpTopic}
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={m.help_page()}
							title="{m.help_page()} (?)"
							aria-keyshortcuts="?"
							onclick={() => helpState.open(helpTopic)}
						>
							<CircleQuestionMark aria-hidden="true" />
						</Button>
					{/if}
					<AccountMenu {name} {onLogout} />
				</div>
			</div>
			{#if menuOpen}
				<div id="mobile-nav" class="flex flex-col gap-4 border-t px-4 py-4 lg:hidden">
					<OrgSwitcher id="org-switcher-mobile" />
					<SideNav badges={{ alerts: openCount }} onNavigate={() => (menuOpen = false)} />
					<ServerVersion />
				</div>
			{/if}
		</header>
		<InstanceHealth />
		<main id="content" tabindex="-1" class="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8">
			{@render children()}
		</main>
	</div>
</div>

{#if helpWanted}
	{#await import('#lib/components/help/HelpPanel.svelte') then { default: HelpPanel }}
		<HelpPanel />
	{/await}
{/if}
{#if Palette}
	<Palette bind:open={paletteOpen} {helpTopic} />
{/if}
{#if stepUpWanted}
	{#await import('#lib/components/auth/StepUpDialog.svelte') then { default: StepUpDialog }}
		<StepUpDialog />
	{/await}
{/if}
