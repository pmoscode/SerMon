import { client, Code, codeOf } from '#lib/api/client.js';
import { AlertService, type Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import { needsAction } from './attention.js';

// Only the alert service: #lib/api/alerting.js brings the descriptors of the whole area.
const alertsApi = client(AlertService);

/** How often the shell asks for the alerts (the engine evaluates every 10 s). */
export const OPEN_REFRESH = 30_000;

/**
 * The active alerts for the whole app (V1-27): the count in the navigation and the situation
 * on the fleet page share one list. The module loads after the first paint (budget, KONZEPT §17).
 */
class OpenAlerts {
	alerts = $state<Alert[]>([]);
	loaded = $state(false);
	#users = 0;
	#timer: ReturnType<typeof setInterval> | undefined;

	/** Firing, neither acknowledged nor muted: what someone has to look at. */
	get open(): Alert[] {
		return this.alerts.filter(needsAction);
	}

	async load(): Promise<void> {
		try {
			this.alerts = (await alertsApi.listAlerts({})).alerts;
			this.loaded = true;
		} catch (error) {
			// An ended session goes to the login page (expiry interceptor); otherwise keep the last list.
			if (codeOf(error) === Code.Unauthenticated) this.alerts = [];
		}
	}

	/** Keeps the list fresh while anyone uses it; returns the function that stops using it. */
	use(): () => void {
		if (this.#users++ === 0) {
			void this.load();
			this.#timer = setInterval(() => void this.load(), OPEN_REFRESH);
		}
		return () => {
			if (--this.#users === 0) clearInterval(this.#timer);
		};
	}
}

export const openAlerts = new OpenAlerts();
