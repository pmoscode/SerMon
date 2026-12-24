/**
 * The open tab of a page lives in its URL (?tab=rules, V1.1-13): a reload, a shared link and the
 * way back from another page show the same tab. The first tab is the page itself, without ?tab=.
 */

/** The tab the URL names; the first one for none or an unknown one (the link may be edited). */
export function tabOf<T extends string>(
	params: Pick<URLSearchParams, 'get'>,
	tabs: readonly [T, ...T[]]
): T {
	const wanted = params.get('tab');
	return tabs.find((t) => t === wanted) ?? tabs[0];
}

/**
 * The address of the page with another tab. Other parameters belong to the tab that is left
 * (e.g. a suggested module) and go, except those in `keep`, which the whole page uses.
 */
export function withTab(
	url: { pathname: string; searchParams: Pick<URLSearchParams, 'getAll'> },
	tab: string,
	tabs: readonly [string, ...string[]],
	keep: readonly string[] = []
): string {
	const params = new URLSearchParams();
	for (const name of keep) {
		for (const value of url.searchParams.getAll(name)) params.append(name, value);
	}
	if (tab !== tabs[0]) params.set('tab', tab);
	const query = params.toString();
	return query ? `${url.pathname}?${query}` : url.pathname;
}
