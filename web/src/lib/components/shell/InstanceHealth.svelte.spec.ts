import { timestampFromMs } from '@bufbuild/protobuf/wkt';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { sessionState } from '#lib/stores/session.svelte.js';
import { fakeSession } from '#lib/test/fakes.js';
import InstanceHealth from './InstanceHealth.svelte';

const problems = [
	{ check: 'ingest_lag', level: 'warning', since: timestampFromMs(Date.now()), value: 75 },
	{ check: 'database_size', level: 'critical', since: timestampFromMs(Date.now()), value: 0.93 },
	{ check: 'dropped_samples', level: 'warning', since: timestampFromMs(Date.now()), value: 30 },
	{
		check: 'dropped_security_events',
		level: 'warning',
		since: timestampFromMs(Date.now()),
		value: 4
	},
	{ check: 'logs_unavailable', level: 'warning', since: timestampFromMs(Date.now()), value: 0 }
];

describe('InstanceHealth', () => {
	beforeEach(() => switchLocale('en'));
	afterEach(() => {
		sessionState.current = undefined;
	});

	it('tells superadmins about the problems of the server in words', async () => {
		sessionState.current = {
			...fakeSession(),
			superadmin: true,
			instanceProblems: problems
		} as never;
		render(InstanceHealth);
		const bar = page.getByRole('status');
		await expect.element(bar).toMatchTextContent(/Agent data arrives late \(75 s\)/);
		await expect.element(bar).toMatchTextContent(/The database is filling up \(93 %\)/);
		await expect.element(bar).toMatchTextContent(/30 samples dropped/);
		await expect
			.element(bar)
			.toMatchTextContent(/4 security events \(logins, sudo, accounts\) dropped/);
		await expect.element(bar).toMatchTextContent(/Logs can't be stored \(Loki unavailable\)/);
		await expect.element(bar).toMatchTextContent(/Critical/);
	});

	// V1-19: the expiry of the agent CA, with the way to the page that rolls it over.
	it('tells superadmins when the agent CA expires and links its page', async () => {
		sessionState.current = {
			...fakeSession(),
			superadmin: true,
			instanceProblems: [
				{
					check: 'agent_ca_expiry',
					level: 'warning',
					since: timestampFromMs(Date.now()),
					value: 62.7
				}
			]
		} as never;
		render(InstanceHealth);
		const bar = page.getByRole('status');
		await expect
			.element(bar)
			.toMatchTextContent(/The agent CA expires in 62 days – a rollover is due/);
		await expect
			.element(page.getByRole('link', { name: 'Open Agent CA' }))
			.toHaveAttribute('href', '/agent-ca');
	});

	it('says when the agent CA has expired', async () => {
		sessionState.current = {
			...fakeSession(),
			superadmin: true,
			instanceProblems: [
				{
					check: 'agent_ca_expiry',
					level: 'critical',
					since: timestampFromMs(Date.now()),
					value: 0
				}
			]
		} as never;
		render(InstanceHealth);
		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent(/The agent CA has expired – agents can no longer connect/);
	});

	it('shows nothing to members of an organization', async () => {
		sessionState.current = {
			...fakeSession(),
			superadmin: false,
			instanceProblems: problems
		} as never;
		render(InstanceHealth);
		expect(page.getByRole('status').elements()).toHaveLength(0);
	});

	it('shows nothing while all is well', async () => {
		sessionState.current = { ...fakeSession(), superadmin: true, instanceProblems: [] } as never;
		render(InstanceHealth);
		expect(page.getByRole('status').elements()).toHaveLength(0);
	});

	// V1-35: the jobs of TimescaleDB (aggregates, compression, retention) and its extension.
	it('tells superadmins when database jobs fail or TimescaleDB is outdated', async () => {
		sessionState.current = {
			...fakeSession(),
			superadmin: true,
			instanceProblems: [
				{ check: 'database_jobs', level: 'critical', since: timestampFromMs(Date.now()), value: 4 },
				{
					check: 'timescaledb_outdated',
					level: 'warning',
					since: timestampFromMs(Date.now()),
					value: 0
				}
			]
		} as never;
		render(InstanceHealth);
		const bar = page.getByRole('status');
		await expect
			.element(bar)
			.toMatchTextContent(/4 database jobs \(aggregates, compression, retention\) are failing/);
		await expect
			.element(bar)
			.toMatchTextContent(
				/TimescaleDB in the database is older than the image – update the extension/
			);
	});

	it('names the failing database jobs in German, too', async () => {
		switchLocale('de');
		sessionState.current = {
			...fakeSession(),
			superadmin: true,
			instanceProblems: [
				{ check: 'database_jobs', level: 'warning', since: timestampFromMs(Date.now()), value: 2 }
			]
		} as never;
		render(InstanceHealth);
		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent(/2 Datenbank-Jobs \(Aggregate, Kompression, Aufbewahrung\) scheitern/);
	});
});
