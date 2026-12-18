/**
 * What needs attention in the fleet (V1-27): the nodes whose figures cross the thresholds, that
 * are offline or that have an open alert – worst first. The fleet's traffic light alone knows only
 * the figures; an SSH brute force left a node "OK".
 */
import { AlertState, type Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import type { NodeSummary } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { assess, severity, type Reason, type Status } from '#lib/fleet/status.js';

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
	/** Figures above the thresholds, highest first. */
	figures: { figure: Reason; value: number }[];
	/** Its open alerts, critical first. */
	alerts: Alert[];
}

const FIGURE: Record<Reason, (n: NodeSummary) => number | undefined> = {
	cpu: (n) => n.figures?.cpuBusyRatio,
	memory: (n) => n.figures?.memoryUsedRatio,
	filesystem: (n) => n.figures?.filesystemMaxUsedRatio
};

/** The nodes that need attention, critical before warning before offline, then by host name. */
export function attention(nodes: NodeSummary[], alerts: Alert[]): Attention[] {
	const byNode = new Map<string, Alert[]>();
	for (const a of alerts.filter(needsAction)) {
		const id = a.key?.nodeId ?? '';
		byNode.set(id, [...(byNode.get(id) ?? []), a]);
	}
	const list: Attention[] = [];
	for (const node of nodes) {
		const { status: figureStatus, reasons } = assess(node);
		if (figureStatus === 'deactivated') continue;
		const open = (byNode.get(node.nodeId) ?? []).sort((a, b) => b.state - a.state);
		const status = raise(figureStatus, open);
		if (status === 'ok' || status === 'scheduled') continue;
		list.push({
			node,
			status,
			figures: reasons.map((figure) => ({ figure, value: FIGURE[figure](node) ?? 0 })),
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
