import { test as base, expect, type Page } from '@playwright/test';

/**
 * Every E2E test runs with a guard that enforces KONZEPT D27 and the strict CSP:
 * - requests to any host other than sermon-server are blocked and fail the test,
 * - console errors (including CSP violations) and uncaught exceptions fail the test. The
 *   exception is the browser's note on API answers a test expects: 401 (nobody logged in, wrong
 *   password) always, others like 404 for a foreign node when the test declares them.
 */
const httpError = /^Failed to load resource: the server responded with a status of (\d{3}) /;

export const test = base.extend<{ guard: void; expectedHttpErrors: number[] }>({
	expectedHttpErrors: [[401], { option: true }],
	guard: [
		async ({ page, baseURL, expectedHttpErrors }, use) => {
			const origin = new URL(baseURL ?? '').origin;
			const foreignRequests: string[] = [];
			const problems: string[] = [];

			await page.route('**/*', (route) => {
				const url = new URL(route.request().url());
				if (url.origin === origin) return route.continue();
				foreignRequests.push(url.href);
				return route.abort('blockedbyclient');
			});
			page.on('console', (msg) => {
				const status = httpError.exec(msg.text())?.[1];
				if (msg.type() === 'error' && !(status && expectedHttpErrors.includes(Number(status)))) {
					problems.push(msg.text());
				}
			});
			page.on('pageerror', (error) => problems.push(error.message));

			await use();

			expect(foreignRequests, 'requests to foreign hosts (KONZEPT D27)').toEqual([]);
			expect(problems, 'console errors or CSP violations').toEqual([]);
		},
		{ auto: true }
	]
});

/**
 * On a narrow screen the page scrolls only down (V1.1-13): nothing sticks out to the right, wide
 * tables scroll in their own box. 320 px is a small phone, or a desktop at 400 % zoom (WCAG 1.4.10).
 */
export async function expectNoSideScroll(page: Page, what = page.url()) {
	const before = page.viewportSize();
	await page.setViewportSize({ width: 320, height: 800 });
	/** What sticks out, unless the page fits: the elements no box on the way up clips. */
	const sticksOut = () => {
		const root = document.documentElement;
		const over = root.scrollWidth - root.clientWidth;
		if (over <= 0) return [];
		const clipped = (el: Element) => {
			let position = getComputedStyle(el).position;
			for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
				const style = getComputedStyle(up);
				// An absolute element belongs to its positioned ancestor, others don't clip it.
				if (position === 'absolute' && style.position === 'static') continue;
				if (style.overflowX !== 'visible') return true;
				position = style.position;
			}
			return false;
		};
		const wide = [...document.querySelectorAll('body *')].filter(
			(el) => el.getBoundingClientRect().right > root.clientWidth && !clipped(el)
		);
		return [
			`${over}px`,
			...wide.slice(-4).map((el) => `<${el.localName} class="${el.getAttribute('class')}">`)
		];
	};
	await expect.poll(() => page.evaluate(sticksOut), `${what} at 320 px`).toEqual([]);
	if (before) await page.setViewportSize(before);
}

export { expect };
