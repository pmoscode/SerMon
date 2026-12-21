import { describe, expect, it } from 'vitest';
import { Pending } from './pending.svelte.js';

describe('Pending', () => {
	it('is active while a tracked promise runs and returns its value', async () => {
		const pending = new Pending();
		let finish: (value: number) => void = () => {};
		const running = pending.track(new Promise<number>((resolve) => (finish = resolve)));

		expect(pending.active).toBe(true);
		finish(7);
		await expect(running).resolves.toBe(7);
		expect(pending.active).toBe(false);
	});

	it('ends when the promise fails and passes the error on', async () => {
		const pending = new Pending();
		const running = pending.track(Promise.reject(new Error('boom')));

		expect(pending.active).toBe(true);
		await expect(running).rejects.toThrow('boom');
		expect(pending.active).toBe(false);
	});

	it('stays active until every tracked promise has settled', async () => {
		const pending = new Pending();
		let first = () => {};
		let second = () => {};
		const a = pending.track(new Promise<void>((resolve) => (first = resolve)));
		const b = pending.track(new Promise<void>((resolve) => (second = resolve)));

		first();
		await a;
		expect(pending.active).toBe(true);
		second();
		await b;
		expect(pending.active).toBe(false);
	});
});
