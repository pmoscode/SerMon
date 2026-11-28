import { create } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { AlertRuleEntrySchema } from '#lib/api/gen/sermon/web/v1/alert_rule_service_pb.js';
import { ruleHelp } from './rulehelp.js';

const entry = (id: string, yaml: string, help?: { de: string; en: string }) =>
	create(AlertRuleEntrySchema, { id, yaml, help });

describe('ruleHelp', () => {
	const rules = ruleHelp([
		entry(
			'system.network.receive_drops_high',
			'spec:\n  type: rate\n  metric: sermon_network_receive_drops_per_second\n  relativeTo: sermon_network_receive_packets_per_second\n',
			{ de: 'Pakete verworfen.', en: 'Packets dropped.' }
		),
		entry('system.unit.failed', 'spec:\n  type: state\n', {
			de: 'Unit fehlgeschlagen.',
			en: 'Unit failed.'
		}),
		entry('custom.no.help', 'spec:\n  metric: sermon_cpu_utilization_ratio\n')
	]);

	it('names the help of a rule in the language and the metric it watches', () => {
		expect(rules.get('system.network.receive_drops_high')).toEqual({
			help: { de: 'Pakete verworfen.', en: 'Packets dropped.' },
			metric: 'sermon_network_receive_drops_per_second'
		});
		expect(rules.get('system.unit.failed')).toEqual({
			help: { de: 'Unit fehlgeschlagen.', en: 'Unit failed.' },
			metric: undefined
		});
	});

	it('leaves out rules without help', () => {
		expect(rules.has('custom.no.help')).toBe(false);
	});

	// The YAML of an organization's own rule is written by its admins: only a metric name of the
	// catalog's form becomes a help topic, nothing else.
	it('takes only a metric name of the catalog form from the YAML', () => {
		const odd = ruleHelp([
			entry('a.b.c', 'spec:\n  metric: "../../pages/admin"\n', { de: 'x', en: 'x' }),
			entry('a.b.d', 'spec:\n  metric: sermon_x # comment\n', { de: 'x', en: 'x' }),
			entry('a.b.e', 'metric: sermon_disk_busy_ratio\n', { de: 'x', en: 'x' })
		]);
		expect(odd.get('a.b.c')?.metric).toBeUndefined();
		expect(odd.get('a.b.d')?.metric).toBe('sermon_x');
		// Only the key of the spec, indented: a top-level "metric" is no rule's metric.
		expect(odd.get('a.b.e')?.metric).toBeUndefined();
	});
});
