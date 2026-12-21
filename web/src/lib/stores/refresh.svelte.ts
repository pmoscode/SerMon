/** Refresh while something runs (a rollout, a delivery), like the updates of a node (V1.1-05). */
export const REFRESH_FAST = 5_000;
/** Refresh of a view whose state changes rarely in the background. */
export const REFRESH_SLOW = 30_000;

/** The part of `document` the refresh needs; tests pass a fake. */
export interface Visibility {
	readonly hidden: boolean;
	addEventListener(type: 'visibilitychange', listener: () => void): void;
	removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/**
 * Loads a view again in the background so that changes made elsewhere (a rollout, a delivery, a
 * module turning healthy) show without reloading the page (V1.1-10). The interval is asked for
 * before each wait, so a view can refresh fast while something runs and slowly otherwise. A hidden
 * tab does not load; when it is shown again after its time was due, it loads at once.
 */
export class AutoRefresh {
	/** A background load runs; the view shows a hint (`RefreshHint`) and stays as it is. */
	refreshing = $state(false);

	readonly #load: () => Promise<unknown>;
	readonly #interval: () => number;
	readonly #doc: Visibility;

	constructor(load: () => Promise<unknown>, interval: () => number, doc: Visibility = document) {
		this.#load = load;
		this.#interval = interval;
		this.#doc = doc;
	}

	/** Starts waiting for the first refresh (the view has loaded itself); returns the stop. */
	start(): () => void {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let due = false;
		let stopped = false;

		const schedule = () => {
			if (!stopped) timer = setTimeout(tick, this.#interval());
		};
		const tick = async () => {
			timer = undefined;
			if (this.#doc.hidden) {
				due = true;
				return;
			}
			this.refreshing = true;
			try {
				await this.#load();
			} catch {
				// The view shows its own error; the next refresh tries again.
			} finally {
				this.refreshing = false;
			}
			schedule();
		};
		const shown = () => {
			if (this.#doc.hidden || !due) return;
			due = false;
			void tick();
		};

		this.#doc.addEventListener('visibilitychange', shown);
		schedule();
		return () => {
			stopped = true;
			clearTimeout(timer);
			this.#doc.removeEventListener('visibilitychange', shown);
		};
	}
}
