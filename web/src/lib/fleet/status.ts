import type { KeyFigures, NodeSummary } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
import { tagPairs } from '#lib/tags/tags.js';

/**
 * Traffic light of a node. Until the alert engine exists (M2), it comes from the key figures:
 * warning from 80 %, critical from 90 % CPU, memory or the fullest file system.
 */
/** scheduled: off as planned, a node with online windows (V1.1-02, ADR 0048). */
export const statuses = [
	'ok',
	'warning',
	'critical',
	'offline',
	'scheduled',
	'deactivated'
] as const;
export type Status = (typeof statuses)[number];

export const WARNING = 0.8;
export const CRITICAL = 0.9;

/** Which figure caused the status. */
export type Reason = 'cpu' | 'memory' | 'filesystem';

export interface Assessment {
	status: Status;
	reasons: Reason[];
}

/** The status of a node (summary or details) and the figures above the thresholds (highest first). */
export function assess(node: {
	online: boolean;
	figures?: KeyFigures;
	deactivated?: boolean;
	scheduledOff?: boolean;
}): Assessment {
	// M5-29: refused by the server, its figures are history.
	if (node.deactivated) return { status: 'deactivated', reasons: [] };
	if (!node.online) return { status: node.scheduledOff ? 'scheduled' : 'offline', reasons: [] };
	const figures: [Reason, number | undefined][] = [
		['cpu', node.figures?.cpuBusyRatio],
		['memory', node.figures?.memoryUsedRatio],
		['filesystem', node.figures?.filesystemMaxUsedRatio]
	];
	const above = figures
		.filter((f): f is [Reason, number] => f[1] !== undefined && f[1] >= WARNING)
		.sort((a, b) => b[1] - a[1]);
	if (above.length === 0) return { status: 'ok', reasons: [] };
	return {
		status: above[0][1] >= CRITICAL ? 'critical' : 'warning',
		reasons: above.map(([r]) => r)
	};
}

/** Order for sorting: problems first. */
export const severity: Record<Status, number> = {
	critical: 0,
	warning: 1,
	offline: 2,
	ok: 3,
	scheduled: 4,
	deactivated: 5
};

/** The status of a node; the fleet page raises it by open alerts (V1-27). */
export type StatusOf = (n: NodeSummary) => Status;
const byFigures: StatusOf = (n) => assess(n).status;

/** Counts per status for the header. */
export function countByStatus(
	nodes: NodeSummary[],
	statusOf: StatusOf = byFigures
): Record<Status, number> {
	const counts: Record<Status, number> = {
		ok: 0,
		warning: 0,
		critical: 0,
		offline: 0,
		scheduled: 0,
		deactivated: 0
	};
	for (const node of nodes) counts[statusOf(node)]++;
	return counts;
}

export interface FleetFilter {
	search: string;
	group: string; // group ID, empty: all
	status: Status | '';
	tag: string; // one key=value pair (M2-29), empty: all
}

/** Whether the node carries the key=value pair. */
function hasTag(n: NodeSummary, pair: string): boolean {
	const at = pair.indexOf('=');
	return at > 0 && n.tags[pair.slice(0, at)] === pair.slice(at + 1);
}

/** Nodes matching the filter, problems first, then by host name. */
export function filterNodes(
	nodes: NodeSummary[],
	filter: FleetFilter,
	statusOf: StatusOf = byFigures
): NodeSummary[] {
	const search = filter.search.trim().toLowerCase();
	return nodes
		.filter((n) => !filter.group || n.groupId === filter.group)
		.filter((n) => !filter.status || statusOf(n) === filter.status)
		.filter((n) => !filter.tag || hasTag(n, filter.tag))
		.filter(
			(n) =>
				!search ||
				n.hostname.toLowerCase().includes(search) ||
				n.groupName.toLowerCase().includes(search) ||
				`${n.osId} ${n.osVersion}`.toLowerCase().includes(search) ||
				tagPairs(n.tags).some((p) => p.toLowerCase().includes(search))
		)
		.sort(
			(a, b) =>
				severity[statusOf(a)] - severity[statusOf(b)] || a.hostname.localeCompare(b.hostname)
		);
}

/** The groups that occur, sorted by name. */
export function groupsOf(nodes: NodeSummary[]): { id: string; name: string }[] {
	const groups = new Map(nodes.map((n) => [n.groupId, n.groupName]));
	return [...groups]
		.map(([id, name]) => ({ id, name }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** The nodes per group (V1-27), groups by name; the order of the nodes stays. */
export function byGroup(
	nodes: NodeSummary[]
): { id: string; name: string; nodes: NodeSummary[] }[] {
	const groups = new Map<string, { id: string; name: string; nodes: NodeSummary[] }>();
	for (const n of nodes) {
		const g = groups.get(n.groupId) ?? { id: n.groupId, name: n.groupName, nodes: [] };
		g.nodes.push(n);
		groups.set(n.groupId, g);
	}
	return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The key=value pairs that occur, sorted (M2-29). */
export function tagsOf(nodes: NodeSummary[]): string[] {
	return [...new Set(nodes.flatMap((n) => tagPairs(n.tags)))].sort();
}
