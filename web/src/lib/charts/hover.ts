/** The bar whose bucket [start, end) holds the time; none in a gap (V1.1-11). */
export function barAt<T extends { start: number; end: number }>(
	bars: T[],
	time: number
): T | undefined {
	return bars.find((b) => time >= b.start && time < b.end);
}

/** The nearest of `count` evenly spaced points to a share 0..1 of the width; none without points. */
export function nearestIndex(share: number, count: number): number | undefined {
	if (count <= 0) return undefined;
	return Math.min(count - 1, Math.max(0, Math.round(share * (count - 1))));
}
