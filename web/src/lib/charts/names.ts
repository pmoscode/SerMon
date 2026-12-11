/** One series to name: an optional prefix (e.g. "read") and its label values. */
export interface Named {
	prefix?: string;
	labels: Record<string, string>;
}

/** Labels that only tell series apart whose other labels are the same (a container id). */
const SECONDARY = new Set(['container']);

/**
 * Short legend names: label values in the order of their names, without labels that are the
 * same for every series and without ids, unless two series would otherwise share a name. A
 * series without anything to tell it by is named after the chart.
 */
export function seriesNames(items: Named[], fallback: string): string[] {
	const constant = (name: string) =>
		items.length > 1 && items.every((i) => i.labels[name] === items[0].labels[name]);
	const parts = items.map((item) => {
		const entries = Object.entries(item.labels)
			.filter(([name]) => !constant(name))
			.sort(([a], [b]) => a.localeCompare(b));
		return {
			primary: [item.prefix, ...entries.filter(([n]) => !SECONDARY.has(n)).map(([, v]) => v)]
				.filter(Boolean)
				.join(' '),
			secondary: entries
				.filter(([n]) => SECONDARY.has(n))
				.map(([, v]) => v)
				.join(' ')
		};
	});
	const counts = new Map<string, number>();
	for (const p of parts) counts.set(p.primary, (counts.get(p.primary) ?? 0) + 1);
	return parts.map(({ primary, secondary }) => {
		if (!primary) return secondary || fallback;
		return counts.get(primary)! > 1 && secondary ? `${primary} (${secondary})` : primary;
	});
}
