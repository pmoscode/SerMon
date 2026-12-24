/**
 * The link from a suggestion ("nginx detected – enable the module?") to the module's form in the
 * page of the group, with the agent's suggestion to start with.
 */

const ID = /^[a-z][a-z0-9_]{0,31}$/;
const MAX_SUGGESTION = 1024;

/** The query of a group's page opening one of its modules (the first tab). */
export function enableQuery(module: string, suggestion = ''): string {
	const q = new URLSearchParams({ module });
	if (suggestion) q.set('suggest', suggestion);
	return q.toString();
}

/** What the query asks to open; nothing for anything else (the link may be edited). */
export function openingOf(
	params: Pick<URLSearchParams, 'get'>
): { module: string; suggestion?: string } | undefined {
	const module = params.get('module') ?? '';
	if (params.get('tab') || !ID.test(module)) return undefined;
	const suggestion = params.get('suggest') ?? '';
	return { module, suggestion: suggestion.length <= MAX_SUGGESTION ? suggestion : '' };
}
