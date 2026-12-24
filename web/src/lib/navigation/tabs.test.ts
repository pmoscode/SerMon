import { describe, expect, it } from 'vitest';
import { tabOf, withTab } from './tabs.js';

const tabs = ['alerts', 'silences', 'rules'] as const;

describe('tabOf', () => {
	it('reads the tab of the URL', () => {
		expect(tabOf(new URLSearchParams('tab=rules'), tabs)).toBe('rules');
	});

	it.each(['', 'tab=', 'tab=evil', 'tab=Rules'])(
		'falls back to the first tab for "%s"',
		(query) => {
			expect(tabOf(new URLSearchParams(query), tabs)).toBe('alerts');
		}
	);
});

describe('withTab', () => {
	const at = (path: string) => new URL(path, 'http://sermon.test');

	it('names the tab in the query of the same page', () => {
		expect(withTab(at('/base/alerts'), 'rules', tabs)).toBe('/base/alerts?tab=rules');
		expect(withTab(at('/alerts?tab=silences'), 'rules', tabs)).toBe('/alerts?tab=rules');
	});

	it('leaves the first tab out: the plain address is the page as it opens', () => {
		expect(withTab(at('/alerts?tab=rules'), 'alerts', tabs)).toBe('/alerts');
	});

	it('drops what belonged to the previous tab, except what the page keeps', () => {
		const url = at('/admin?tab=silences&group=g1&module=nginx');
		expect(withTab(url, 'rules', tabs)).toBe('/admin?tab=rules');
		const node = at('/nodes/1?from=a&to=b&tab=rules');
		expect(withTab(node, 'silences', tabs, ['from', 'to'])).toBe(
			'/nodes/1?from=a&to=b&tab=silences'
		);
		expect(withTab(node, 'alerts', tabs, ['from', 'to'])).toBe('/nodes/1?from=a&to=b');
	});
});
