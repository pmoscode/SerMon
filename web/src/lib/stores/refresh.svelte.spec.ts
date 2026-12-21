import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoRefresh, type Visibility } from './refresh.svelte.js';

class FakeDocument implements Visibility {
	hidden = false;
	listeners = new Set<() => void>();
	addEventListener(_: 'visibilitychange', listener: () => void) {
		this.listeners.add(listener);
	}
	removeEventListener(_: 'visibilitychange', listener: () => void) {
		this.listeners.delete(listener);
	}
	show(hidden: boolean) {
		this.hidden = hidden;
		for (const l of this.listeners) l();
	}
}

describe('AutoRefresh', () => {
	let doc: FakeDocument;
	let loads: number;
	const load = async () => {
		loads += 1;
	};

	beforeEach(() => {
		vi.useFakeTimers();
		doc = new FakeDocument();
		loads = 0;
	});
	afterEach(() => vi.useRealTimers());

	it('loads again after each interval', async () => {
		const stop = new AutoRefresh(load, () => 1000, doc).start();

		await vi.advanceTimersByTimeAsync(999);
		expect(loads).toBe(0);
		await vi.advanceTimersByTimeAsync(1);
		expect(loads).toBe(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(loads).toBe(2);
		stop();
	});

	it('asks for the interval before each wait, so it can speed up and slow down', async () => {
		let fast = true;
		const stop = new AutoRefresh(load, () => (fast ? 100 : 1000), doc).start();

		await vi.advanceTimersByTimeAsync(100);
		expect(loads).toBe(1);
		fast = false;
		await vi.advanceTimersByTimeAsync(100);
		expect(loads).toBe(2); // this wait was already scheduled fast
		await vi.advanceTimersByTimeAsync(900);
		expect(loads).toBe(2);
		await vi.advanceTimersByTimeAsync(100);
		expect(loads).toBe(3);
		stop();
	});

	it('does not load in a hidden tab and loads at once when it is shown again', async () => {
		const stop = new AutoRefresh(load, () => 1000, doc).start();
		doc.show(true);

		await vi.advanceTimersByTimeAsync(5000);
		expect(loads).toBe(0);

		doc.show(false);
		await vi.advanceTimersByTimeAsync(0);
		expect(loads).toBe(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(loads).toBe(2);
		stop();
	});

	it('does not load on showing the tab before its time was due', async () => {
		const stop = new AutoRefresh(load, () => 1000, doc).start();
		doc.show(true);
		doc.show(false);

		await vi.advanceTimersByTimeAsync(0);
		expect(loads).toBe(0);
		stop();
	});

	it('stops loading and listening when stopped', async () => {
		const stop = new AutoRefresh(load, () => 1000, doc).start();
		stop();

		await vi.advanceTimersByTimeAsync(5000);
		expect(loads).toBe(0);
		expect(doc.listeners.size).toBe(0);
	});

	it('marks the background load while it runs', async () => {
		let finish = () => {};
		const slow = () => new Promise<void>((resolve) => (finish = resolve));
		const refresh = new AutoRefresh(slow, () => 1000, doc);
		const stop = refresh.start();

		await vi.advanceTimersByTimeAsync(1000);
		expect(refresh.refreshing).toBe(true);
		finish();
		await vi.advanceTimersByTimeAsync(0);
		expect(refresh.refreshing).toBe(false);
		stop();
	});

	it('keeps going after a failed load', async () => {
		let calls = 0;
		const flaky = async () => {
			calls += 1;
			if (calls === 1) throw new Error('offline');
		};
		const stop = new AutoRefresh(flaky, () => 1000, doc).start();

		await vi.advanceTimersByTimeAsync(2000);
		expect(calls).toBe(2);
		stop();
	});
});
