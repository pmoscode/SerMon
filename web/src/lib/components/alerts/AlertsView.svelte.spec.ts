import { create } from '@bufbuild/protobuf';
import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { Code } from '#lib/api/client.js';
import { alertingApi } from '#lib/api/alerting.js';
import {
	AlertHistoryKind,
	AlertSchema,
	AlertState,
	ListAlertsResponseSchema
} from '#lib/api/gen/sermon/web/v1/alert_pb.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { m } from '#lib/paraglide/messages.js';
import { stepUpState } from '#lib/stores/stepup.svelte.js';
import { rpcError, stepUpError } from '#lib/test/fakes.js';
import { helpState } from '#lib/stores/help.svelte.js';
import AlertsView from './AlertsView.svelte';

// The filters go to the URL (V1.1-15); a component test has no router.
const goto = vi.hoisted(() => vi.fn<(path: string) => Promise<void>>(() => Promise.resolve()));
vi.mock('$app/navigation', () => ({ goto }));

const now = Date.now();
const hostile = '<img src=x onerror=alert(1)>';

const brute = create(AlertSchema, {
	key: {
		ruleId: 'security.ssh.bruteforce',
		nodeId: '0193f5a0-0000-7000-8000-000000000001',
		dimension: 'ip=192.0.2.7'
	},
	state: AlertState.CRITICAL,
	ruleName: { de: 'SSH-Brute-Force', en: 'SSH brute force' },
	dimensionLabels: { ip: '192.0.2.7' },
	hostname: 'web-01',
	groupId: 'g1',
	groupName: 'web',
	since: timestampFromMs(now - 120_000),
	fireTime: timestampFromMs(now - 300_000),
	labels: { category: 'security' },
	value: 60,
	unit: 'count',
	fields: { user: hostile, ts: '2026-12-24T09:41:27Z' },
	muted: true,
	canAcknowledge: true
});
const disk = create(AlertSchema, {
	key: {
		ruleId: 'system.filesystem.full_soon',
		nodeId: '0193f5a0-0000-7000-8000-000000000002',
		dimension: 'mountpoint=/var'
	},
	state: AlertState.PENDING,
	ruleName: { de: 'Dateisystem bald voll', en: 'File system full soon' },
	dimensionLabels: { mountpoint: '/var' },
	hostname: 'db-01',
	groupId: 'g2',
	groupName: 'db',
	since: timestampFromMs(now - 60_000),
	value: 5.25,
	unit: 'hours'
});

function listing(...alerts: (typeof brute)[]) {
	return create(ListAlertsResponseSchema, { alerts });
}

describe('AlertsView', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => {
		vi.restoreAllMocks();
		if (stepUpState.open) stepUpState.finish(false);
	});

	it('leads to the charts of the node around the firing, in the area of the rule (M3-19)', async () => {
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(brute, disk));
		render(AlertsView);
		// V1-27: the pending section and each card's way to the cause fold out.
		await page.getByRole('button', { name: /^Pending/ }).click();
		await page.getByRole('button', { name: 'Investigate SSH brute force on web-01' }).click();
		await page.getByRole('button', { name: /^Investigate .* on db-01$/ }).click();
		const links = page.getByRole('link', { name: 'Charts around the time' });
		await expect.element(links.first()).toBeVisible();
		const href = new URL(links.first().element().getAttribute('href')!, 'http://x');
		expect(href.pathname).toBe('/nodes/0193f5a0-0000-7000-8000-000000000001');
		expect(Date.parse(href.searchParams.get('from')!)).toBe(now - 300_000 - 3600_000);
		expect(href.searchParams.get('tab')).toBe('security');
		// The pending alert by its start, without an area for its rule.
		const pending = new URL(links.nth(1).element().getAttribute('href')!, 'http://x');
		expect(Date.parse(pending.searchParams.get('from')!)).toBe(now - 60_000 - 3600_000);
		expect(pending.searchParams.get('tab')).toBeNull();
	});

	// V1.1-14: with 20 alerts there would be 20 main actions; the primary colour is for one per view.
	it('offers acknowledging without the weight of a main action', async () => {
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(brute));
		render(AlertsView);
		const button = page.getByRole('button', { name: /^Acknowledge/ });
		await expect.element(button).toBeVisible();
		expect(button.element().classList.contains('bg-primary')).toBe(false);
	});

	it('shows the alerts with their state, values and host data as text', async () => {
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(brute, disk));
		render(AlertsView);

		const cards = page.getByRole('article');
		await expect.element(cards.first()).toMatchTextContent('SSH brute force');
		// V1-27: firing first; pending folded until opened.
		expect(cards.elements()).toHaveLength(1);
		const pending = page.getByRole('button', { name: /^Pending/ });
		await expect.element(pending).toHaveAttribute('aria-expanded', 'false');
		await pending.click();
		expect(cards.elements()).toHaveLength(2);
		await expect.element(cards.first()).toMatchTextContent('Critical');
		await expect.element(cards.first()).toMatchTextContent('Muted');
		await expect.element(cards.first()).toMatchTextContent('ip: 192.0.2.7');
		// The hostile user name stays text.
		await expect.element(cards.first()).toMatchTextContent(hostile);
		// V1.1-13: the time of the event in local time, not the UTC text of the server.
		const local = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' });
		await expect
			.element(cards.first())
			.toMatchTextContent(local.format(new Date('2026-12-24T09:41:27Z')));
		expect(document.querySelector('img')).toBeNull();
		await expect.element(cards.nth(1)).toMatchTextContent('Pending');
		await expect.element(cards.nth(1)).toMatchTextContent('5.25 h'); // the matcher normalizes the no-break space;
		// Only what the caller may acknowledge has the button.
		expect(page.getByRole('button', { name: /Acknowledge/ }).elements()).toHaveLength(1);
		await expect.element(page.getByText('1 firing, 1 of them critical')).toBeVisible();
	});

	// ADR 0025: events from classic log files; anyone on the host could have written them.
	it('marks alerts from unverified log files with icon, text and help', async () => {
		const forged = create(AlertSchema, {
			...brute,
			key: { ...brute.key!, dimension: 'ip=192.0.2.8' },
			dimensionLabels: { ip: '192.0.2.8' },
			fields: { user: 'root', source: 'unverified' }
		});
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(forged, brute));
		render(AlertsView);

		const note = page.getByRole('note');
		await expect
			.element(note)
			.toMatchTextContent('Source not verified: a log file any local user can write to.');
		expect(note.elements()).toHaveLength(1);
		await expect
			.element(page.getByRole('button', { name: 'Help: Unverified source' }))
			.toBeVisible();
		// Shown as the note, not again as a field.
		const card = page.getByRole('article').filter({ hasText: '192.0.2.8' });
		expect(card.element().textContent).not.toContain('unverified');
	});

	it('filters by state, group and search', async () => {
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(brute, disk));
		render(AlertsView);

		await page.getByLabelText('State').selectOptions('pending');
		expect(goto.mock.lastCall?.[0]).toMatch(/\?state=pending$/);
		await expect.element(page.getByRole('article')).toMatchTextContent('db-01');
		await page.getByLabelText('State').selectOptions('');
		await page.getByLabelText('Group').selectOptions('web');
		await expect.element(page.getByRole('article')).toMatchTextContent('web-01');
		await page.getByLabelText('Search').fill('nothing like this');
		await expect.element(page.getByText(m.alerts_no_match())).toBeVisible();
		await page.getByRole('button', { name: 'Reset filter' }).click();
		// Without a filter the pending section is folded again.
		expect(page.getByRole('article').elements()).toHaveLength(1);
	});

	it('acknowledges after the step-up and reloads', async () => {
		const list = vi
			.spyOn(alertingApi.alerts, 'listAlerts')
			.mockResolvedValueOnce(listing(brute))
			.mockResolvedValue(
				listing(
					create(AlertSchema, {
						...brute,
						canAcknowledge: false,
						acknowledgedBy: 'Mia',
						acknowledgeTime: timestampFromMs(now)
					})
				)
			);
		const ack = vi
			.spyOn(alertingApi.alerts, 'acknowledgeAlert')
			.mockRejectedValueOnce(stepUpError())
			.mockResolvedValueOnce({} as never);
		render(AlertsView);

		await page.getByRole('button', { name: 'Acknowledge SSH brute force on web-01' }).click();
		await vi.waitFor(() => expect(stepUpState.open).toBe(true));
		stepUpState.finish(true);

		await expect.element(page.getByText(/Acknowledged by Mia/)).toBeVisible();
		expect(ack).toHaveBeenCalledTimes(2);
		expect(ack.mock.calls[1][0]).toEqual({ key: brute.key });
		expect(list).toHaveBeenCalledTimes(2);
		expect(page.getByRole('button', { name: /Acknowledge/ }).elements()).toHaveLength(0);
	});

	// V1.1-16: 13 new nodes are one line with one button, not 13 cards.
	const token = (n: number, over: { canAcknowledge?: boolean } = {}) =>
		create(AlertSchema, {
			key: {
				ruleId: 'security.enrollment.token_used',
				nodeId: `0193f5a0-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`,
				dimension: ''
			},
			state: AlertState.WARNING,
			ruleName: { de: 'Enrollment-Token benutzt', en: 'Enrollment token used' },
			hostname: `new-${String(n).padStart(2, '0')}`,
			groupId: 'g1',
			groupName: 'web',
			since: timestampFromMs(now - n * 60_000),
			value: 1,
			unit: 'count',
			canAcknowledge: over.canAcknowledge ?? true
		});
	const tokens = (count: number) => Array.from({ length: count }, (_, i) => token(i + 1));

	it('bundles the alerts of a rule, folded when there are many', async () => {
		const single = create(AlertSchema, { ...brute, muted: false });
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(single, ...tokens(13)));
		render(AlertsView);

		const cards = page.getByRole('article');
		await expect.element(cards.first()).toMatchTextContent('SSH brute force');
		expect(cards.elements()).toHaveLength(1);
		const toggle = page.getByRole('button', { name: /^Enrollment token used/ });
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect.element(toggle).toMatchTextContent('(13)');
		// Folded it still says where and since when.
		await expect
			.element(page.getByText('new-01, new-02, new-03 and 10 more · latest 1 minute ago'))
			.toBeVisible();
		await toggle.click();
		expect(cards.elements()).toHaveLength(14);
		await expect.element(cards.nth(1)).toMatchTextContent(/Enrollment token used on new-01/);
	});

	it('shows hidden characters of a host name instead of letting it reorder the others', async () => {
		const evil = create(AlertSchema, { ...token(1), hostname: 'evil\u202e' });
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(evil, token(2)));
		render(AlertsView);
		await expect.element(page.getByText(/^evil⟨U\+202E⟩, new-02 ·/)).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'evil⟨U+202E⟩' })).toBeVisible();
	});

	it('shows a small bundle open and any bundle while a filter is on', async () => {
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(...tokens(3)));
		const view = await render(AlertsView);
		await expect.element(page.getByRole('article').first()).toMatchTextContent('new-01');
		expect(page.getByRole('article').elements()).toHaveLength(3);
		await view.unmount();

		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(...tokens(13)));
		render(AlertsView);
		await expect
			.element(page.getByRole('button', { name: /^Enrollment token used/ }))
			.toHaveAttribute('aria-expanded', 'false');
		await page.getByLabelText('Search').fill('new-1');
		expect(page.getByRole('article').elements()).toHaveLength(4);
	});

	it('controls the rows of its own section when a rule is in two', async () => {
		const handled = tokens(4).map((a, i) =>
			create(AlertSchema, {
				...a,
				key: { ...a.key!, dimension: `d=${i}` },
				canAcknowledge: false,
				acknowledgedBy: 'Mia'
			})
		);
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(...tokens(5), ...handled));
		render(AlertsView);
		const toggles = page.getByRole('button', { name: /^Enrollment token used/ });
		await expect.element(toggles.nth(1)).toBeVisible();
		const ids = toggles.elements().map((t) => t.getAttribute('aria-controls')!);
		expect(new Set(ids).size).toBe(2);
		await toggles.nth(1).click();
		expect(document.getElementById(ids[0])!.querySelectorAll('article')).toHaveLength(0);
		expect(document.getElementById(ids[1])!.querySelectorAll('article')).toHaveLength(4);
	});

	it('acknowledges a bundle at once, only what the caller may, with one step-up', async () => {
		const list = [...tokens(4), token(5, { canAcknowledge: false })];
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(...list));
		const one = vi.spyOn(alertingApi.alerts, 'acknowledgeAlert');
		const all = vi
			.spyOn(alertingApi.alerts, 'acknowledgeAlerts')
			.mockRejectedValueOnce(stepUpError())
			.mockResolvedValueOnce({ acknowledged: 4 } as never);
		render(AlertsView);

		await page
			.getByRole('button', { name: 'Acknowledge all (4): Enrollment token used', exact: true })
			.click();
		await vi.waitFor(() => expect(stepUpState.open).toBe(true));
		stepUpState.finish(true);
		await vi.waitFor(() => expect(all).toHaveBeenCalledTimes(2));
		expect(all.mock.calls[1][0]).toEqual({ keys: list.slice(0, 4).map((a) => a.key) });
		expect(one).not.toHaveBeenCalled();
	});

	it('acknowledges more than a call takes in several calls', async () => {
		const many = Array.from({ length: 201 }, (_, i) =>
			create(AlertSchema, { ...token(1), key: { ...token(1).key!, dimension: `d=${i}` } })
		);
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(...many));
		const all = vi
			.spyOn(alertingApi.alerts, 'acknowledgeAlerts')
			.mockResolvedValue({ acknowledged: 1 } as never);
		render(AlertsView);
		await page.getByRole('button', { name: /^Acknowledge all \(201\)/ }).click();
		await vi.waitFor(() => expect(all).toHaveBeenCalledTimes(2));
		expect(all.mock.calls.map((c) => c[0].keys?.length)).toEqual([200, 1]);
	});

	it('explains an alert that stopped firing meanwhile', async () => {
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(brute));
		vi.spyOn(alertingApi.alerts, 'acknowledgeAlert').mockRejectedValue(
			rpcError(Code.FailedPrecondition)
		);
		render(AlertsView);

		await page.getByRole('button', { name: /Acknowledge/ }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent(m.alert_error_not_firing());
	});

	it('opens the history on demand', async () => {
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(brute));
		const history = vi.spyOn(alertingApi.alerts, 'getAlertHistory').mockResolvedValue({
			entries: [
				{ kind: AlertHistoryKind.ACKNOWLEDGED, by: 'Mia', time: timestampFromMs(now), fields: {} },
				{
					kind: AlertHistoryKind.STATE_CHANGED,
					from: AlertState.OK,
					to: AlertState.CRITICAL,
					value: 60,
					time: timestampFromMs(now - 60_000),
					fields: { user: 'root' }
				}
			]
		} as never);
		render(AlertsView);

		const toggle = page.getByRole('button', { name: 'Investigate SSH brute force on web-01' });
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
		expect(history).not.toHaveBeenCalled();
		await toggle.click();
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
		const region = page.getByRole('region', { name: 'History of SSH brute force on web-01' });
		await expect.element(region).toMatchTextContent('Acknowledged by Mia');
		await expect.element(region).toMatchTextContent('OK → Critical');
		await expect.element(region).toMatchTextContent('User: root');
	});

	it('has loading, error with retry and empty states', async () => {
		let release: (v: ReturnType<typeof listing>) => void = () => {};
		const list = vi
			.spyOn(alertingApi.alerts, 'listAlerts')
			.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)) as never)
			.mockRejectedValueOnce(rpcError(Code.Unavailable))
			.mockResolvedValueOnce(listing());
		const view = await render(AlertsView);
		await expect.element(page.getByRole('status')).toHaveTextContent(m.loading());
		release(listing());
		await expect.element(page.getByRole('heading', { name: 'No active alerts' })).toBeVisible();
		await view.unmount();

		render(AlertsView);
		await expect.element(page.getByRole('alert')).toHaveTextContent(m.error_unavailable());
		await page.getByRole('button', { name: 'Try again' }).click();
		await expect.element(page.getByRole('heading', { name: 'No active alerts' })).toBeVisible();
		expect(list).toHaveBeenCalledTimes(3);
	});

	// V1-29: the rule's help next to its name – text only, the admins write their own rules – and
	// the way to the help of the metric it watches.
	it('explains an alert by the help of its rule and leads to its metric', async () => {
		vi.spyOn(alertingApi.alerts, 'listAlerts').mockResolvedValue(listing(brute, disk));
		vi.spyOn(alertingApi.rules, 'listAlertRules').mockResolvedValue({
			rules: [
				{
					id: 'system.filesystem.full_soon',
					yaml: 'spec:\n  type: prediction\n  metric: sermon_filesystem_utilization_ratio\n',
					help: { de: 'Läuft voll.', en: 'Fills up.\n<img src=x onerror=alert(1)>' }
				},
				{
					id: 'security.ssh.bruteforce',
					yaml: 'spec:\n  type: event\n',
					help: { de: 'Angriff.', en: 'An attack.' }
				}
			]
		} as never);
		const open = vi.spyOn(helpState, 'open').mockImplementation(() => {});
		render(AlertsView);
		await page.getByRole('button', { name: /^Pending/ }).click();

		const tip = page.getByRole('button', { name: 'Help: File system full soon' });
		await tip.click();
		const popover = page.getByRole('dialog');
		await expect.element(popover).toMatchTextContent(/Fills up\.\s*<img src=x onerror=alert\(1\)>/);
		expect(document.querySelector('img[src="x"]')).toBeNull();
		await popover.getByRole('button', { name: /^What does .* measure\?$/ }).click();
		expect(open).toHaveBeenCalledWith('metrics/sermon_filesystem_utilization_ratio');
		// A rule without a metric explains itself only.
		await page.getByRole('button', { name: 'Help: SSH brute force' }).click();
		await expect.element(page.getByText('An attack.')).toBeVisible();
	});
});
