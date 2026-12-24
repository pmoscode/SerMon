import { describe, expect, it } from 'vitest';
import { currentItem, navSections, type NavItem } from './sections.js';

const ids = (roles: { orgAdmin: boolean; superadmin: boolean }) =>
	navSections(roles).map((s) => [s.id, s.items.map((i) => i.id)]);

describe('navSections', () => {
	it('groups the pages from the overview down to the details', () => {
		expect(ids({ orgAdmin: false, superadmin: false })).toEqual([
			['monitor', ['fleet', 'alerts']],
			['analyze', ['dashboards', 'capacity', 'heatmap', 'compare', 'anomalies']],
			['events', ['logs', 'security', 'updates']]
		]);
	});

	it('adds the administration for org admins and the instance for superadmins', () => {
		expect(ids({ orgAdmin: true, superadmin: true }).slice(3)).toEqual([
			['manage', ['notifications', 'admin', 'instance']]
		]);
		expect(ids({ orgAdmin: false, superadmin: true }).slice(3)).toEqual([['manage', ['instance']]]);
	});
});

describe('currentItem', () => {
	const items: NavItem[] = navSections({ orgAdmin: true, superadmin: true }).flatMap(
		(s) => s.items
	);

	it.each([
		['/fleet', 'fleet'],
		['/nodes/42', 'fleet'],
		['/nodes/add', 'fleet'],
		['/dashboards/7', 'dashboards'],
		['/organizations', 'instance'],
		['/agent-ca', 'instance'],
		['/groups/42', 'admin'],
		['/security', 'security'],
		['/settings/security', undefined],
		['/alerts', 'alerts']
	])('marks the item of %s', (path, want) => {
		expect(currentItem(items, path)?.id).toBe(want);
	});
});
