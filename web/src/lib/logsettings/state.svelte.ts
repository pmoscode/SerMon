import { adminApi } from '#lib/api/admin.js';
import type {
	GetLogSettingsResponse,
	GroupLogSettings
} from '#lib/api/gen/sermon/web/v1/log_settings_pb.js';
import { severities } from '#lib/logs/filter.js';
import { severityNameLabel } from '#lib/logs/labels.js';
import { needsStepUp, withStepUp } from '#lib/stores/stepup.svelte.js';
import { m } from '#lib/paraglide/messages.js';
import { logSettingsError } from './errors.js';

/** The log settings of the organization, for its own page and the pages of its groups. */
export class LogSettingsState {
	data = $state.raw<GetLogSettingsResponse | undefined>(undefined);
	status = $state<'loading' | 'ready' | 'error'>('loading');
	failure = $state('');
	busy = $state(false);
	/** When the settings were read. */
	now = $state(0);

	async load(): Promise<void> {
		try {
			this.data = await adminApi.logSettings.getLogSettings({});
			this.now = Date.now();
			this.status = 'ready';
		} catch (error) {
			this.failure = logSettingsError(error);
			this.status = 'error';
		}
	}

	retry(): void {
		this.status = 'loading';
		void this.load();
	}

	/** Runs a change with a step-up; the message of a failure, empty on success. */
	async change(run: () => Promise<unknown>): Promise<string> {
		try {
			await withStepUp(run);
			await this.load();
			return '';
		} catch (error) {
			if (needsStepUp(error)) return '';
			return logSettingsError(error);
		}
	}

	/** A change by a button of the page: its failure stands above the settings. */
	async act(run: () => Promise<unknown>): Promise<void> {
		this.busy = true;
		this.failure = await this.change(run);
		this.busy = false;
	}
}

/** What the agents of a group send, in one line. */
export function groupSummary(g: GroupLogSettings): string {
	const s = g.settings;
	if (!s?.enabled) return m.logsettings_summary_off();
	const parts = [
		s.minSeverity > 0 && s.minSeverity <= severities.length
			? m.logs_filter_at_least({ severity: severityNameLabel(severities[s.minSeverity - 1]) })
			: m.logsettings_all_severities()
	];
	if (s.excludeUnits.length)
		parts.push(m.logsettings_summary_units({ count: s.excludeUnits.length }));
	if (s.files.length) parts.push(m.logsettings_summary_files({ count: s.files.length }));
	return parts.join(' · ');
}
