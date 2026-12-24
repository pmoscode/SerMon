/**
 * What needs attention in the fleet (V1-27): the nodes whose figures cross the thresholds, that
 * are offline or that have an open alert – worst first. The fleet's traffic light alone knows only
 * the figures; an SSH brute force left a node "OK".
 */
import { AlertState, type Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import type { NodeSummary } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { assess, severity, type Status } from '#lib/fleet/status.js';
import { byRule } from './view.js';

/** Firing and neither acknowledged nor muted. */
export function needsAction(a: Alert): boolean {
	const firing = a.state === AlertState.WARNING || a.state === AlertState.CRITICAL;
	return firing && !a.acknowledgedBy && !a.muted;
}

/** A node's status raised by its open alerts; offline and deactivated stay as they are. */
export function raise(status: Status, alerts: Alert[]): Status {
	if (status === 'offline' || status === 'deactivated') return status;
	const open = alerts.filter(needsAction);
	if (open.length === 0) return status;
	const worst = open.some((a) => a.state === AlertState.CRITICAL) ? 'critical' : 'warning';
	return severity[worst] < severity[status] ? worst : status;
}

export interface Attention {
	node: NodeSummary;
	status: Status;
	/** Its open alerts, critical first. */
	alerts: Alert[];
}

/** The nodes that need attention, critical before warning before offline, then by host name. */
export function attention(nodes: NodeSummary[], alerts: Alert[]): Attention[] {
	const byNode = new Map<string, Alert[]>();
	for (const a of alerts.filter(needsAction)) {
		const id = a.key?.nodeId ?? '';
		byNode.set(id, [...(byNode.get(id) ?? []), a]);
	}
	const list: Attention[] = [];
	for (const node of nodes) {
		const figureStatus = assess(node).status;
		if (figureStatus === 'deactivated') continue;
		const open = (byNode.get(node.nodeId) ?? []).sort((a, b) => b.state - a.state);
		const status = raise(figureStatus, open);
		if (status === 'ok' || status === 'scheduled') continue;
		list.push({
			node,
			status,
			alerts: open
		});
	}
	return list.sort(
		(a, b) =>
			severity[a.status] - severity[b.status] ||
			b.alerts.length - a.alerts.length ||
			a.node.hostname.localeCompare(b.node.hostname)
	);
}

/** From this many nodes with the same open alert on, the situation names it. */
const COMMON = 3;

/**
 * The rule that is open on most nodes (V1.1-16): after a rollout every new node has the same
 * finding, which the situation says once.
 */
export function commonCause(list: Attention[]): { alert: Alert; nodes: number } | undefined {
	const causes = new Map<string, { alert: Alert; nodes: number }>();
	for (const a of list) {
		for (const { ruleId, alerts } of byRule(a.alerts)) {
			const cause = causes.get(ruleId) ?? { alert: alerts[0], nodes: 0 };
			cause.nodes++;
			causes.set(ruleId, cause);
		}
	}
	const [most] = [...causes.values()].sort((a, b) => b.nodes - a.nodes);
	return most && most.nodes >= COMMON ? most : undefined;
}
