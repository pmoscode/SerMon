/**
 * Counts running promises of one action, e.g. the submission of a form, so that only its button
 * shows the spinner while other actions of the component share their own busy state (V1.1-10).
 */
export class Pending {
	#count = $state(0);

	get active(): boolean {
		return this.#count > 0;
	}

	/** Tracks the promise; returns it unchanged (value and error). */
	async track<T>(promise: Promise<T>): Promise<T> {
		this.#count += 1;
		try {
			return await promise;
		} finally {
			this.#count -= 1;
		}
	}
}
