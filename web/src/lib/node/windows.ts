/**
 * The online windows of a node (V1.1-02, ADR 0048): weekly windows in which a node that runs only
 * at times comes online. Shown on the node page and edited there.
 */
import { create } from '@bufbuild/protobuf';
import { OnlineWindowSchema, type OnlineWindow } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { durationText, timeOfMinutes, weekdays } from '#lib/notify/forms.js';
import { m } from '#lib/paraglide/messages.js';

/** The most windows of a node (as the server). */
export const MAX_ONLINE_WINDOWS = 14;

type Fields = Pick<OnlineWindow, 'days' | 'startMinute' | 'durationMinutes' | 'timeZone'>;

/** The window as text: days from Monday, start, duration and zone. */
export function windowSummary(w: Fields): string {
	return m.online_window_summary({
		days: weekdays
			.filter((d) => w.days.includes(d.day))
			.map((d) => d.name())
			.join(', '),
		start: timeOfMinutes(w.startMinute),
		duration: durationText(w.durationMinutes),
		zone: w.timeZone
	});
}

/** A new window: every day at 01:00 for four hours in the zone. */
export function newWindow(zone: string): OnlineWindow {
	return create(OnlineWindowSchema, {
		days: weekdays.map((d) => d.day),
		startMinute: 60,
		durationMinutes: 240,
		timeZone: zone
	});
}

/** Whether the server would take the window (it checks the zone itself). */
export function windowComplete(w: Fields): boolean {
	return (
		w.days.length > 0 &&
		w.timeZone !== '' &&
		w.startMinute >= 0 &&
		w.startMinute < 1440 &&
		w.durationMinutes >= 15 &&
		w.durationMinutes <= 1440
	);
}
