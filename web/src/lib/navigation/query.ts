/** Filters of a list that live in the URL of its page (V1.1-15); see UrlFilter. */

/** The named parameters of the URL; a missing one is empty, which filters nothing. */
export function readQuery<K extends string>(
	params: Pick<URLSearchParams, 'get'>,
	names: readonly K[]
): Record<K, string> {
	return Object.fromEntries(names.map((n) => [n, params.get(n) ?? ''])) as Record<K, string>;
}

/** The address with these parameters: empty ones go, all others of the page stay. */
export function withQuery(
	url: { pathname: string; searchParams: { toString(): string } },
	values: Record<string, string>
): string {
	const params = new URLSearchParams(url.searchParams.toString());
	for (const [name, value] of Object.entries(values)) {
		if (value) params.set(name, value);
		else params.delete(name);
	}
	const query = params.toString();
	return query ? `${url.pathname}?${query}` : url.pathname;
}
