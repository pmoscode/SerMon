import { create } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { AlertSchema, AlertState, type Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import { NodeSummarySchema, type NodeSummary } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { attention, commonCause, needsAction, raise } from './attention.js';

type NodeExtra = {
	online?: boolean;
	deactivated?: boolean;
	scheduledOff?: boolean;
	figures?: { cpuBusyRatio?: number; filesystemMaxUsedRatio?: number };
};

function node(id: string, extra: NodeExtra = {}): NodeSummary {
	return create(NodeSummarySchema, {
		nodeId: id,
		hostname: id,
		online: true,
		figures: { cpuBusyRatio: 0.1, memoryUsedRatio: 0.2, filesystemMaxUsedRatio: 0.3 },
		...extra
	});
}

function alert(
	nodeId: string,
	state: AlertState,
	extra: { acknowledgedBy?: string; muted?: boolean } = {}
): Alert {
	return create(AlertSchema, {
		key: { ruleId: 'sermon.system.cpu_high', nodeId, dimension: '' },
		state,
		...extra
	});
}

describe('needsAction', () => {
	it('keeps firing alerts nobody acknowledged or muted', () => {
		expect(needsAction(alert('a', AlertState.CRITICAL))).toBe(true);
		expect(needsAction(alert('a', AlertState.WARNING))).toBe(true);
		expect(needsAction(alert('a', AlertState.PENDING))).toBe(false);
		expect(needsAction(alert('a', AlertState.RESOLVED))).toBe(false);
		expect(needsAction(alert('a', AlertState.CRITICAL, { acknowledgedBy: 'alice' }))).toBe(false);
		expect(needsAction(alert('a', AlertState.CRITICAL, { muted: true }))).toBe(false);
	});
});

describe('attention', () => {
	it('is empty when every node is fine', () => {
		expect(attention([node('a'), node('b')], [])).toEqual([]);
	});

	it('lists nodes by their figures, offline ones and open alerts, worst first', () => {
		const list = attention(
			[
				node('ok'),
				node('busy', { figures: { cpuBusyRatio: 0.85 } }),
				node('down', { online: false }),
				node('attacked'),
				node('full', { figures: { filesystemMaxUsedRatio: 0.95 } })
			],
			[alert('attacked', AlertState.CRITICAL)]
		);
		expect(list.map((a) => [a.node.nodeId, a.status])).toEqual([
			['attacked', 'critical'],
			['full', 'critical'],
			['busy', 'warning'],
			['down', 'offline']
		]);
		expect(list[0].alerts).toHaveLength(1);
	});

	it('raises the status by an alert, never lowers it', () => {
		const [warned] = attention([node('a')], [alert('a', AlertState.WARNING)]);
		expect(warned.status).toBe('warning');
		const [critical] = attention(
			[node('b', { figures: { cpuBusyRatio: 0.95 } })],
			[alert('b', AlertState.WARNING)]
		);
		expect(critical.status).toBe('critical');
	});

	it('keeps offline nodes offline and shows their alerts', () => {
		const [down] = attention([node('a', { online: false })], [alert('a', AlertState.CRITICAL)]);
		expect(down.status).toBe('offline');
		expect(down.alerts).toHaveLength(1);
	});

	it('leaves out deactivated nodes, handled alerts and alerts of other nodes', () => {
		expect(
			attention(
				[node('off', { deactivated: true, online: false }), node('a')],
				[
					alert('a', AlertState.CRITICAL, { acknowledgedBy: 'bob' }),
					alert('gone', AlertState.CRITICAL)
				]
			)
		).toEqual([]);
	});
});

// V1.1-02: a node off as planned (online windows, ADR 0048) needs no attention of its own.
describe('nodes off as planned', () => {
	it('are left out, unless an alert of theirs is open', () => {
		const backup = node('backup', { online: false, scheduledOff: true });
		expect(attention([backup], [])).toEqual([]);
		expect(attention([backup], [alert('backup', AlertState.WARNING)]).map((a) => a.status)).toEqual(
			['warning']
		);
	});
});

describe('raise', () => {
	it('lifts a status by open alerts, never lowers it, leaves offline and deactivated', () => {
		const warning = [alert('a', AlertState.WARNING)];
		const critical = [alert('a', AlertState.CRITICAL), ...warning];
		expect(raise('ok', [])).toBe('ok');
		expect(raise('ok', warning)).toBe('warning');
		expect(raise('warning', critical)).toBe('critical');
		expect(raise('critical', warning)).toBe('critical');
		expect(raise('offline', critical)).toBe('offline');
		expect(raise('deactivated', critical)).toBe('deactivated');
		expect(raise('ok', [alert('a', AlertState.CRITICAL, { muted: true })])).toBe('ok');
	});
});

// V1.1-16: after a rollout every new node has the same finding (enrollment token used); the
// situation says so once.
describe('commonCause', () => {
	const rule = (nodeId: string, ruleId: string, dimension = '') =>
		create(AlertSchema, { key: { ruleId, nodeId, dimension }, state: AlertState.WARNING });
	const nodes = ['a', 'b', 'c', 'd'].map((id) => node(id));

	it('names the rule that is open on most nodes, from three nodes on', () => {
		const alerts = [
			...['a', 'b', 'c', 'd'].map((id) => rule(id, 'security.enrollment.token_used')),
			...['a', 'b', 'c'].map((id) => rule(id, 'system.cpu.usage_high'))
		];
		const cause = commonCause(attention(nodes, alerts));
		expect(cause?.alert.key?.ruleId).toBe('security.enrollment.token_used');
		expect(cause?.nodes).toBe(4);
	});

	it('counts nodes, not alerts', () => {
		const alerts = [1, 2, 3].map((n) => rule('a', 'security.ssh.bruteforce', `ip=${n}`));
		expect(commonCause(attention(nodes, alerts))).toBeUndefined();
		expect(commonCause([])).toBeUndefined();
	});
});
