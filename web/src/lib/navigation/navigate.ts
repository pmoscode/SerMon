import { goto } from '$app/navigation';

/**
 * Navigates within the app, replacing the history entry (redirects, not user navigation).
 * The targets come from HOME, safeRedirect and loginPath: always same-origin app paths.
 */
export function redirectTo(path: string): Promise<void> {
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- dynamic app paths, checked above
	return goto(path, { replaceState: true });
}

/**
 * Opens another tab of the current page (path from withTab). It replaces the history entry, so
 * "back" leaves the page instead of walking through its tabs; scroll position and focus stay.
 */
export function openTab(path: string): void {
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- the path of the current page
	void goto(path, { replace: true, reset: false });
}
