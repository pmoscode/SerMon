/**
 * The main navigation (KONZEPT §17, V1-27): the pages in sections from the overview down to the
 * details – first what needs attention (fleet, alerts), then the evaluations of the fleet, then
 * the events of its hosts, last the administration. Plain data, the shell renders it.
 */

/** The pages of the navigation; route ids without parameters, resolved by the shell. */
export type NavRoute =
	| '/(app)/fleet'
	| '/(app)/alerts'
	| '/(app)/dashboards'
	| '/(app)/capacity'
	| '/(app)/heatmap'
	| '/(app)/compare'
	| '/(app)/anomalies'
	| '/(app)/logs'
	| '/(app)/security'
	| '/(app)/updates'
	| '/(app)/notifications'
	| '/(app)/admin'
	| '/(app)/organizations';

export type NavItemId =
	| 'fleet'
	| 'alerts'
	| 'dashboards'
	| 'capacity'
	| 'heatmap'
	| 'compare'
	| 'anomalies'
	| 'logs'
	| 'security'
	| 'updates'
	| 'notifications'
	| 'admin'
	| 'instance';

export interface NavItem {
	id: NavItemId;
	route: NavRoute;
	/** Path prefixes that belong to the item, its own first. */
	paths: string[];
}

export type NavSectionId = 'monitor' | 'analyze' | 'events' | 'manage';

export interface NavSection {
	id: NavSectionId;
	items: NavItem[];
}

const item = (id: NavItemId, route: NavRoute, ...also: string[]): NavItem => ({
	id,
	route,
	paths: [route.slice('/(app)'.length), ...also]
});

/** The sections the roles may see; the server stays the authority. */
export function navSections(roles: { orgAdmin: boolean; superadmin: boolean }): NavSection[] {
	const sections: NavSection[] = [
		{
			id: 'monitor',
			items: [item('fleet', '/(app)/fleet', '/nodes'), item('alerts', '/(app)/alerts')]
		},
		{
			id: 'analyze',
			items: [
				item('dashboards', '/(app)/dashboards'),
				item('capacity', '/(app)/capacity'),
				item('heatmap', '/(app)/heatmap'),
				item('compare', '/(app)/compare'),
				item('anomalies', '/(app)/anomalies')
			]
		},
		{
			id: 'events',
			items: [
				item('logs', '/(app)/logs'),
				item('security', '/(app)/security'),
				item('updates', '/(app)/updates')
			]
		}
	];
	const manage: NavItem[] = [
		...(roles.orgAdmin
			? [item('notifications', '/(app)/notifications'), item('admin', '/(app)/admin', '/groups')]
			: []),
		// The pages of the instance (V1-19): one item, the pages link each other.
		...(roles.superadmin ? [item('instance', '/(app)/organizations', '/agent-ca')] : [])
	];
	if (manage.length > 0) sections.push({ id: 'manage', items: manage });
	return sections;
}

/** The item a path belongs to (prefix by whole segments), none for pages outside the navigation. */
export function currentItem(items: NavItem[], pathname: string): NavItem | undefined {
	return items.find((i) =>
		i.paths.some((p) => pathname === p || pathname.startsWith(p.endsWith('/') ? p : `${p}/`))
	);
}
