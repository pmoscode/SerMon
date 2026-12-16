import { create } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { OnlineWindowSchema } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { Weekday } from '#lib/api/gen/sermon/web/v1/silence_pb.js';
import { MAX_ONLINE_WINDOWS, newWindow, windowComplete, windowSummary } from './windows.js';

// V1.1-02: the online windows of a node (ADR 0048).
describe('online windows', () => {
	const nightly = create(OnlineWindowSchema, {
		days: [Weekday.SATURDAY, Weekday.MONDAY],
		startMinute: 90,
		durationMinutes: 240,
		timeZone: 'Europe/Berlin'
	});

	it('read as days from Monday, start, duration and zone', () => {
		expect(windowSummary(nightly)).toContain('01:30');
		expect(windowSummary(nightly)).toContain('4 h');
		expect(windowSummary(nightly)).toContain('Europe/Berlin');
		const summary = windowSummary(nightly);
		expect(summary.indexOf('Mo')).toBeLessThan(summary.indexOf('Sa'));
	});

	it('start on every weekday at night in the given zone', () => {
		const w = newWindow('Europe/Berlin');
		expect(w.days).toHaveLength(7);
		expect(windowComplete(w)).toBe(true);
		expect(w.timeZone).toBe('Europe/Berlin');
	});

	it('need a day, a zone and 15 minutes to 24 hours', () => {
		expect(windowComplete(nightly)).toBe(true);
		expect(windowComplete({ ...nightly, days: [] })).toBe(false);
		expect(windowComplete({ ...nightly, timeZone: '' })).toBe(false);
		expect(windowComplete({ ...nightly, durationMinutes: 10 })).toBe(false);
		expect(windowComplete({ ...nightly, durationMinutes: 1441 })).toBe(false);
		expect(windowComplete({ ...nightly, startMinute: 1440 })).toBe(false);
		expect(MAX_ONLINE_WINDOWS).toBe(14);
	});
});
