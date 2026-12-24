import { describe, expect, it } from 'vitest';
import { enableQuery, openingOf } from './link.js';

describe('enableQuery and openingOf', () => {
	it('round-trip a module and the agent suggestion', () => {
		const q = new URLSearchParams(enableQuery('nginx', '{"port":8080}'));
		expect(openingOf(q)).toEqual({ module: 'nginx', suggestion: '{"port":8080}' });
		expect(openingOf(new URLSearchParams(enableQuery('nginx')))).toEqual({
			module: 'nginx',
			suggestion: ''
		});
	});

	it('ignore other tabs and edited links', () => {
		for (const q of ['tab=logs&module=nginx', 'module=Nginx', 'module=../x', ''])
			expect(openingOf(new URLSearchParams(q)), q).toBeUndefined();
		const long = new URLSearchParams(enableQuery('nginx', 'x'.repeat(2000)));
		expect(openingOf(long)?.suggestion).toBe('');
	});
});
