import { untrack } from 'svelte';
import { page } from '$app/state';
import { updateAddress } from './navigate.js';
import { readQuery, withQuery } from './query.js';

/**
 * The filters of a list that is loaded as a whole (fleet, alerts): they apply at once and stay in
 * the URL, so a reload, a shared link and the way back show the same list (V1.1-15). Create it
 * while a component is set up.
 */
export class UrlFilter<K extends string> {
	values = $state.raw({} as Record<K, string>);
	readonly #names: readonly K[];
	/** Own changes on their way into the URL; until they are there, it is behind the fields. */
	#writing = 0;

	constructor(...names: K[]) {
		this.#names = names;
		this.values = readQuery(page.url.searchParams, names);
		// Another way to this page (a link, back and forward) brings its own filters.
		$effect(() => {
			const found = readQuery(page.url.searchParams, names);
			if (this.#writing === 0) untrack(() => (this.values = found));
		});
	}

	/** Whether anything is filtered. */
	get active(): boolean {
		return this.#names.some((n) => this.values[n] !== '');
	}

	set(name: K, value: string): void {
		this.#write({ ...this.values, [name]: value });
	}

	clear(): void {
		this.#write(readQuery({ get: () => null }, this.#names));
	}

	#write(values: Record<K, string>): void {
		this.values = values;
		this.#writing++;
		void updateAddress(withQuery(page.url, values)).finally(() => this.#writing--);
	}
}
