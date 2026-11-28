<script lang="ts">
	import Activity from '@lucide/svelte/icons/activity';
	import Bell from '@lucide/svelte/icons/bell';
	import Building2 from '@lucide/svelte/icons/building-2';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import GitCompare from '@lucide/svelte/icons/git-compare';
	import Grid3x3 from '@lucide/svelte/icons/grid-3x3';
	import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
	import Megaphone from '@lucide/svelte/icons/megaphone';
	import PackageCheck from '@lucide/svelte/icons/package-check';
	import ScrollText from '@lucide/svelte/icons/scroll-text';
	import Server from '@lucide/svelte/icons/server';
	import ShieldAlert from '@lucide/svelte/icons/shield-alert';
	import Users from '@lucide/svelte/icons/users';
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		currentItem,
		navSections,
		type NavItemId,
		type NavSectionId
	} from '#lib/navigation/sections.js';
	import { m } from '#lib/paraglide/messages.js';
	import { sessionState } from '#lib/stores/session.svelte.js';

	/** The grouped main navigation (V1-27); `badges` adds a count to an item (firing alerts). */
	let {
		badges = {},
		onNavigate
	}: { badges?: Partial<Record<NavItemId, number>>; onNavigate?: () => void } = $props();

	const sections = $derived(
		navSections({
			orgAdmin: sessionState.current?.orgAdmin ?? false,
			superadmin: sessionState.current?.superadmin ?? false
		})
	);
	// Paths without the base path of the app.
	const pathname = $derived('/' + page.url.pathname.slice(resolve('/').length).replace(/^\/+/, ''));
	const current = $derived(
		currentItem(
			sections.flatMap((s) => s.items),
			pathname
		)?.id
	);

	const icons: Record<NavItemId, Component> = {
		fleet: Server,
		alerts: Bell,
		dashboards: LayoutDashboard,
		capacity: ChartColumn,
		heatmap: Grid3x3,
		compare: GitCompare,
		anomalies: Activity,
		logs: ScrollText,
		security: ShieldAlert,
		updates: PackageCheck,
		notifications: Megaphone,
		admin: Users,
		organizations: Building2
	};
	const labels: Record<NavItemId, () => string> = {
		fleet: () => m.nav_fleet(),
		alerts: () => m.nav_alerts(),
		dashboards: () => m.nav_dashboards(),
		capacity: () => m.capacity_title(),
		heatmap: () => m.heatmap_title(),
		compare: () => m.compare_title(),
		anomalies: () => m.anomalies_title(),
		logs: () => m.nav_logs(),
		security: () => m.nav_security_events(),
		updates: () => m.nav_updates(),
		notifications: () => m.nav_notifications(),
		admin: () => m.nav_admin(),
		organizations: () => m.nav_organizations()
	};
	const headings: Record<NavSectionId, () => string> = {
		monitor: () => m.nav_section_monitor(),
		analyze: () => m.nav_section_analyze(),
		events: () => m.nav_section_events(),
		manage: () => m.nav_section_manage()
	};
</script>

<nav aria-label={m.shell_navigation()} class="flex flex-col gap-4 text-sm">
	{#each sections as section (section.id)}
		<div class="flex flex-col gap-0.5">
			<h2
				id="nav-{section.id}"
				class="px-2 pb-1 text-[0.7rem] font-semibold tracking-wider text-muted-foreground uppercase"
			>
				{headings[section.id]()}
			</h2>
			<ul class="flex flex-col gap-0.5" aria-labelledby="nav-{section.id}">
				{#each section.items as item (item.id)}
					{@const Icon = icons[item.id]}
					{@const count = badges[item.id] ?? 0}
					<li>
						<a
							href={resolve(item.route)}
							aria-current={current === item.id ? 'page' : undefined}
							onclick={() => onNavigate?.()}
							class="flex items-center gap-2 rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none aria-[current=page]:bg-secondary aria-[current=page]:font-medium aria-[current=page]:text-foreground"
						>
							<Icon class="size-4 shrink-0" aria-hidden="true" />
							<span class="truncate">{labels[item.id]()}</span>
							{#if count > 0}
								<span
									class="ml-auto rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white tabular-nums dark:bg-red-500"
								>
									{count}<span class="sr-only">{` ${m.nav_badge_firing()}`}</span>
								</span>
							{/if}
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</nav>
