import { describe, expect, it } from 'vitest';
import { rankCommands, type Command } from './commands.js';

const cmd = (id: string, label: string, kind: Command['kind'] = 'page', hint = ''): Command => ({
	id,
	label,
	kind,
	hint
});

const all = [
	cmd('fleet', 'Fleet'),
	cmd('logs', 'Logs'),
	cmd('n1', 'web-01', 'node', 'production · debian 13'),
	cmd('n2', 'db-01', 'node', 'production · almalinux 10'),
	cmd('n3', 'web-02', 'node', 'staging · alpine 3.22'),
	cmd('add', 'Add node', 'action')
];

describe('rankCommands', () => {
	it('lists the pages and actions without a query, but no nodes', () => {
		expect(rankCommands('', all).map((c) => c.id)).toEqual(['fleet', 'logs', 'add']);
	});

	it('puts a match at the start before one inside, then the shorter label', () => {
		expect(rankCommands('web', all).map((c) => c.id)).toEqual(['n1', 'n3']);
		// In the label before only in the hint; equal ranks: the shorter label first.
		expect(rankCommands('o', all).map((c) => c.id)).toEqual(['logs', 'add', 'n2', 'n1']);
	});

	it('matches every word, in the label or the hint, ignoring case', () => {
		expect(rankCommands('PROD web', all).map((c) => c.id)).toEqual(['n1']);
		expect(rankCommands('alpine', all).map((c) => c.id)).toEqual(['n3']);
		expect(rankCommands('web nothing', all)).toEqual([]);
	});

	it('keeps at most the limit', () => {
		expect(rankCommands('0', all, 2)).toHaveLength(2);
	});
});
