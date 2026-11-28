/**
 * The entries of the command palette (KONZEPT §17, V1-27): pages, nodes and actions, found by
 * every word of the query in the label or the hint. Plain data, ranked without I/O.
 */
export interface Command {
	id: string;
	kind: 'page' | 'node' | 'action';
	label: string;
	/** Searched as well and shown below the label (group and OS of a node). */
	hint: string;
}

/** 0: the label starts with the word, 1: contains it, 2: only the hint does; -1: no match. */
function rankOf(word: string, c: Command): number {
	const label = c.label.toLowerCase();
	const at = label.indexOf(word);
	if (at === 0) return 0;
	if (at > 0) return 1;
	return c.hint.toLowerCase().includes(word) ? 2 : -1;
}

/**
 * The matching commands, best first. Without a query: pages and actions only – a long fleet
 * would push them out of sight.
 */
export function rankCommands(query: string, commands: Command[], limit = 50): Command[] {
	const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return commands.filter((c) => c.kind !== 'node').slice(0, limit);
	const ranked: { c: Command; rank: number; index: number }[] = [];
	commands.forEach((c, index) => {
		const ranks = words.map((w) => rankOf(w, c));
		if (ranks.some((r) => r < 0)) return;
		ranked.push({ c, rank: Math.max(...ranks), index });
	});
	return ranked
		.sort((a, b) => a.rank - b.rank || a.c.label.length - b.c.label.length || a.index - b.index)
		.slice(0, limit)
		.map((r) => r.c);
}
