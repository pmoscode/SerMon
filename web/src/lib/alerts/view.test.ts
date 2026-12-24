import { create, type MessageInitShape } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { AlertSchema, AlertState, type Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import { formatBytes, formatDuration, formatPercent } from '#lib/format/format.js';
import {
	alertValue,
	byRule,
	countAlerts,
	fieldLabel,
	fieldValue,
	filterAlerts,
	groupsOf,
	bySection,
	kindOf,
	ruleName,
	sectionOf,
	shownFields,
	unverifiedSource
} from './view.js';

type Init = Exclude<MessageInitShape<typeof AlertSchema>, Alert>;

function alert(over: Init): Alert {
	return create(AlertSchema, {
		key: { ruleId: 'system.cpu.usage_high', nodeId: 'n1', dimension: '' },
		state: AlertState.WARNING,
		ruleName: { de: 'Hohe CPU-Auslastung', en: 'High CPU usage' },
		hostname: 'web-01',
		groupId: 'g1',
		groupName: 'web',
		...over
	} satisfies Init);
}

const list = [
	alert({ state: AlertState.CRITICAL }),
	alert({ state: AlertState.WARNING, hostname: 'db-01', groupId: 'g2', groupName: 'db' }),
	alert({
		state: AlertState.PENDING,
		key: { ruleId: 'system.memory.usage_high', nodeId: 'n1', dimension: '' },
		ruleName: { de: 'Hoher Speicherverbrauch', en: 'High memory usage' }
	}),
	alert({ state: AlertState.RESOLVED, dimensionLabels: { mountpoint: '/var' } })
];

describe('alert view', () => {
	it('sorts states into firing, pending and resolved', () => {
		expect(list.map(kindOf)).toEqual(['firing', 'firing', 'pending', 'resolved']);
		expect(countAlerts(list)).toEqual({ firing: 2, pending: 1, resolved: 1, critical: 1 });
	});

	it('filters by state, group and search over host, rule and dimension', () => {
		expect(filterAlerts(list, { state: 'firing', group: '', search: '' })).toHaveLength(2);
		expect(filterAlerts(list, { state: '', group: 'g2', search: '' })).toEqual([list[1]]);
		expect(filterAlerts(list, { state: '', group: '', search: 'DB-0' })).toEqual([list[1]]);
		expect(filterAlerts(list, { state: '', group: '', search: 'memory' })).toEqual([list[2]]);
		expect(filterAlerts(list, { state: '', group: '', search: '/var' })).toEqual([list[3]]);
		expect(filterAlerts(list, { state: '', group: '', search: 'Hohe CPU' })).toHaveLength(3);
	});

	it('lists the groups once, by name', () => {
		expect(groupsOf(list)).toEqual([
			{ id: 'g2', name: 'db' },
			{ id: 'g1', name: 'web' }
		]);
	});

	it('names the rule in the language, falling back to its ID', () => {
		expect(ruleName(list[0], 'de')).toBe('Hohe CPU-Auslastung');
		expect(ruleName(list[0], 'en')).toBe('High CPU usage');
		expect(ruleName(alert({ ruleName: undefined }), 'en')).toBe('system.cpu.usage_high');
	});

	it('names an unverified source in words and keeps other values', () => {
		expect(fieldLabel('source')).toBe('Source');
		expect(fieldValue('source', 'unverified', 'en')).toBe('not verified');
		expect(fieldValue('source', 'journal', 'en')).toBe('journal');
		expect(fieldValue('user', 'unverified', 'en')).toBe('unverified');
		expect(unverifiedSource({ source: 'unverified' })).toBe(true);
		expect(unverifiedSource({ user: 'unverified' })).toBe(false);
	});

	// V1.1-13: the server sends the time of an event in UTC; the page shows local time everywhere.
	it('shows the time of an event like every other time, with seconds', () => {
		const at = new Date('2026-12-24T09:41:27Z');
		for (const locale of ['de', 'en'] as const) {
			const local = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' });
			expect(fieldValue('ts', '2026-12-24T09:41:27Z', locale)).toBe(local.format(at));
		}
		// Anything else stays as it came: the text of a host is never guessed into a date.
		expect(fieldValue('ts', '1', 'en')).toBe('1');
		expect(fieldValue('ts', '2026-99-99T00:00:00Z', 'en')).toBe('2026-99-99T00:00:00Z');
		expect(fieldValue('user', '2026-12-24T09:41:27Z', 'en')).toBe('2026-12-24T09:41:27Z');
	});

	it('formats values in the units of the rules', () => {
		expect(alertValue('ratio', 0.964, 'en')).toBe(formatPercent(0.964, 'en'));
		expect(alertValue('hours', 5.25, 'de')).toBe('5,25 h');
		expect(alertValue('per_minute', 3, 'en')).toBe('3 /min');
		expect(alertValue('count', 12, 'en')).toBe('12');
		expect(alertValue('seconds', 90, 'en')).toBe(formatDuration(90, 'en'));
		expect(alertValue('bytes_per_second', 2048, 'en')).toBe(formatBytes(2048, 'en') + '/s');
		expect(alertValue('', 1234.5, 'en')).toBe('1,235');
	});
});

// V1-27: the page shows what needs someone first, then what is handled, then the rest.
describe('alert sections', () => {
	it('sorts each alert into one section', () => {
		expect(sectionOf(alert({ state: AlertState.CRITICAL }))).toBe('open');
		expect(sectionOf(alert({ state: AlertState.WARNING, acknowledgedBy: 'bob' }))).toBe('handled');
		expect(sectionOf(alert({ state: AlertState.WARNING, muted: true }))).toBe('handled');
		expect(sectionOf(alert({ state: AlertState.PENDING }))).toBe('pending');
		expect(sectionOf(alert({ state: AlertState.RESOLVED }))).toBe('resolved');
	});

	it('groups the alerts in the order of the sections, leaving out empty ones', () => {
		const list = [
			alert({ state: AlertState.PENDING }),
			alert({ state: AlertState.CRITICAL }),
			alert({ state: AlertState.WARNING, muted: true })
		];
		expect(bySection(list).map((s) => [s.section, s.alerts.length])).toEqual([
			['open', 1],
			['handled', 1],
			['pending', 1]
		]);
	});
});

// V1.1-16: 13 times the same finding is one line, not 13 cards.
describe('alerts by rule', () => {
	it('bundles the alerts of a rule where its first one stands', () => {
		const memory = { ruleId: 'system.memory.usage_high', nodeId: 'n1', dimension: '' };
		const cpu = [alert({}), alert({ hostname: 'web-02' }), alert({ hostname: 'web-03' })];
		const mem = alert({ key: memory });
		const bundles = byRule([cpu[0], mem, cpu[1], cpu[2]]);
		expect(bundles.map((b) => b.ruleId)).toEqual([
			'system.cpu.usage_high',
			'system.memory.usage_high'
		]);
		expect(bundles[0].alerts).toEqual(cpu);
		expect(bundles[1].alerts).toEqual([mem]);
		expect(byRule([])).toEqual([]);
	});

	it('leaves out fields the dimension or the note tells already', () => {
		const a = alert({
			dimensionLabels: { ip: '192.0.2.7' },
			fields: { ip: '192.0.2.7', user: 'root', source: 'unverified', port: '22' }
		});
		expect(shownFields(a)).toEqual([
			['user', 'root'],
			['port', '22']
		]);
		// Another value under the same name is news.
		const b = alert({ dimensionLabels: { ip: '192.0.2.7' }, fields: { ip: '192.0.2.8' } });
		expect(shownFields(b)).toEqual([['ip', '192.0.2.8']]);
	});
});
