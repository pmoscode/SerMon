/**
 * What is under way on a node (V1.1-05): the open runs, an asked-for refresh and a reboot the
 * host hasn't come back from, as the server says – so the page shows the same after leaving it.
 */
import { timestampDate, type Timestamp } from '@bufbuild/protobuf/wkt';
import {
	UpdateRunState,
	type GetNodeUpdatesResponse
} from '#lib/api/gen/sermon/web/v1/update_pb.js';
import { formatAgo } from '#lib/format/format.js';
import type { Locale } from '#lib/i18n/locale.svelte.js';
import { m } from '#lib/paraglide/messages.js';
import { runKindLabel } from './labels.js';

/** How often the page asks again while something is under way (ms). */
export const POLL_MS = 5000;

/** Whether anything is under way. */
export function activityOpen(res: GetNodeUpdatesResponse | undefined): boolean {
	return !!res && (res.openRuns.length > 0 || !!res.refresh || !!res.rebootWaiting);
}

/** Whether updating, rebooting or replacing the agent should wait: a run or a reboot is open. */
export function blocksActions(res: GetNodeUpdatesResponse | undefined): boolean {
	return !!res && (res.openRuns.length > 0 || !!res.rebootWaiting);
}

function since(at: Timestamp | undefined, now: Date, locale: Locale): string {
	return at ? formatAgo(timestampDate(at), now, locale) : '–';
}

/** One line per thing under way: the refresh first, then the runs newest first, the reboot. */
export function activityLines(
	res: GetNodeUpdatesResponse | undefined,
	now: Date,
	locale: Locale
): string[] {
	if (!res) return [];
	const lines: string[] = [];
	const line = (what: string, state: string) => m.updates_activity_line({ what, state });
	if (res.refresh) {
		lines.push(
			line(
				m.updates_refresh(),
				res.refresh.state === UpdateRunState.SENT
					? m.updates_activity_listing()
					: m.updates_activity_waiting()
			)
		);
	}
	for (const run of res.openRuns) {
		const state =
			run.state === UpdateRunState.RUNNING
				? m.updates_activity_running({ since: since(run.startTime ?? run.createTime, now, locale) })
				: run.state === UpdateRunState.SENT
					? m.updates_activity_sent()
					: m.updates_activity_waiting();
		lines.push(line(runKindLabel(run.kind), state));
	}
	const reboot = res.rebootWaiting;
	if (reboot) {
		lines.push(
			line(
				runKindLabel(reboot.kind),
				m.updates_activity_returning({
					since: since(reboot.endTime ?? reboot.createTime, now, locale)
				})
			)
		);
	}
	return lines;
}
