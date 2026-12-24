import { describe, expect, it } from 'vitest';
import { readQuery, withQuery } from './query.js';

const at = (path: string) => new URL(path, 'http://x');

describe('filters in the URL', () => {
	it('reads the named parameters, missing ones are empty', () => {
		const names = ['q', 'group'] as const;
		expect(readQuery(at('/fleet?q=web+01&tab=x').searchParams, names)).toEqual({
			q: 'web 01',
			group: ''
		});
	});

	it('writes what is set, drops what is empty and keeps the rest of the address', () => {
		expect(withQuery(at('/alerts?tab=rules&q=old'), { q: 'a&b=c', group: '' })).toBe(
			'/alerts?tab=rules&q=a%26b%3Dc'
		);
		expect(withQuery(at('/fleet?q=web'), { q: '' })).toBe('/fleet');
	});
});
