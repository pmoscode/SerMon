import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../e2e/fixtures';
import {
	PASSWORD,
	admin,
	caddyCA,
	call,
	exec,
	execAsync,
	invitationLink,
	login,
	openNode,
	ownerSQL,
	publishAgentRepo,
	publishBeta,
	repoScript,
	setupToken,
	tamperDownload,
	watchProcesses
} from './stack';

/** FULL=1: the whole demo (playwright.demo.config.ts). */
const full = process.env.FULL === '1';

/**
 * The M1 demo (IMPLEMENTIERUNGSPLAN §4): a fresh installation, seven Linux hosts – Debian, Ubuntu,
 * the RHEL family and Fedora with systemd, Alpine with OpenRC – get
 * the agent with the one-liner from the UI, and within 2 minutes they show up with metrics. A user
 * of another organization sees none of it.
 */

const other = { name: 'Bea Beta', email: 'bea@example.org' };
/** running, stopped or what the init system says, for systemd and OpenRC. */
function serviceState(agent: { service: string; init: 'systemd' | 'openrc' }): string {
	if (agent.init === 'systemd') {
		const state = exec(agent.service, 'systemctl is-active sermon-agent || true').trim();
		return state === 'active' ? 'running' : state;
	}
	const state = exec(agent.service, 'rc-service sermon-agent status 2>&1 || true');
	return /started/.test(state) ? 'running' : /stopped/.test(state) ? 'stopped' : state.trim();
}

const agents = [
	{ service: 'agent-debian-12', host: 'web-01', trust: 'system', os: 'debian', init: 'systemd' },
	{
		service: 'agent-debian-13',
		host: 'web-02',
		trust: 'fingerprint',
		os: 'debian',
		init: 'systemd'
	},
	{ service: 'agent-ubuntu-24-04', host: 'db-01', trust: 'system', os: 'ubuntu', init: 'systemd' },
	// The RHEL family and Fedora (M2-19).
	{ service: 'agent-rockylinux-9', host: 'app-01', trust: 'system', os: 'rocky', init: 'systemd' },
	{
		service: 'agent-almalinux-10',
		host: 'app-02',
		trust: 'fingerprint',
		os: 'almalinux',
		init: 'systemd'
	},
	{ service: 'agent-fedora-44', host: 'dev-01', trust: 'system', os: 'fedora', init: 'systemd' },
	// Alpine with OpenRC and without journald (M2-20).
	{ service: 'agent-alpine-3-22', host: 'edge-01', trust: 'system', os: 'alpine', init: 'openrc' }
] as const;
/** Containers reach the proxy as sermon.test and the agent port of the server directly. */
const inside = 'https://sermon.test';
/**
 * Fresh hosts for the signed agent packages (M2-21), installed by install.sh --repo from the
 * server's package repository (M4-20).
 */
const packageHosts = [
	{
		service: 'pkg-debian-13',
		host: 'pkg-01',
		init: 'systemd',
		// The versions of agent and helper, one per line; release as the package manager writes it.
		versions: "dpkg-query -W -f='${Version}\\n' sermon-agent sermon-helper",
		release: '1',
		refused: 'apt cannot read the repository'
	},
	{
		service: 'pkg-rockylinux-9',
		host: 'pkg-02',
		init: 'systemd',
		versions: "rpm -q --qf '%{VERSION}-%{RELEASE}\\n' sermon-agent sermon-helper",
		release: '1',
		refused: 'dnf cannot install'
	},
	{
		service: 'pkg-alpine-3-22',
		host: 'pkg-03',
		init: 'openrc',
		versions: "apk info -e -v sermon-agent sermon-helper | sed 's/^sermon-[a-z]*-//'",
		release: 'r1',
		refused: 'apk cannot read the repository'
	}
] as const;
/** Trusts Caddy's CA system-wide: update-ca-certificates (Debian, Ubuntu, Alpine) or update-ca-trust (RHEL, Fedora). */
const trustCA =
	'if command -v update-ca-certificates >/dev/null; then cat > /usr/local/share/ca-certificates/sermon-e2e.crt && update-ca-certificates >/dev/null 2>&1; else cat > /etc/pki/ca-trust/source/anchors/sermon-e2e.crt && update-ca-trust; fi';
const agentURL = 'https://server:8443';

/**
 * The root helper (M4-04, ADR 0035) answers the user sermon only: everyone else finds its socket
 * closed (0660) or, as root, gets no answer (SO_PEERCRED).
 */
function expectHelperForSermonOnly(service: string, agent: string, manager: RegExp) {
	const ask = (user: string) =>
		exec(service, `runuser -u ${user} -- ${agent} helper status 2>&1 || echo "exit=$?"`);
	const status = ask('sermon');
	expect(status, `${service}: ${status}`).toMatch(manager);
	expect(status).toContain('allow_remote_reboot = false');
	expect(ask('nobody'), service).toMatch(/no right to the root helper's socket[\s\S]*exit=1/);
	expect(
		exec(service, `${agent} helper status 2>&1 || echo "exit=$?"`),
		`${service} as root`
	).toMatch(/closed without an answer[\s\S]*exit=1/);
}

test('a fresh installation monitors seven hosts within two minutes, packages install and remove cleanly, and Org B sees nothing', async ({
	page,
	browser,
	baseURL
}) => {
	// Since M4-12 the hosts also install their updates through the root helper and report again.
	test.setTimeout(25 * 60_000);
	// Setup with the token from the server log, then the first login.
	await page.goto('/');
	await expect(page).toHaveURL(/\/setup/);
	await page.getByLabel('Setup token').fill(setupToken());
	await page.getByLabel('Organization name').fill('Alpha GmbH');
	await page.getByLabel('Name', { exact: true }).fill(admin.name);
	await page.getByLabel('Email address').fill(admin.email);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByLabel('Repeat password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Set up' }).click();
	await expect(page).toHaveURL(/\/login\?reason=setup_done/);
	await login(page, admin.email);
	await expect(page.getByRole('heading', { name: 'No nodes yet' })).toBeVisible();

	// Nodes belong to a group: the add-node wizard leads to the group management.
	await page.getByRole('link', { name: 'Add node' }).click();
	await page.getByRole('link', { name: 'Create a group' }).click();
	await page.getByRole('tab', { name: 'Groups', exact: true }).click();
	await page.getByLabel('New group').fill('servers');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(
		page
			.getByRole('tabpanel', { name: 'Groups', exact: true })
			.getByText('servers', { exact: true })
	).toBeVisible();

	// One token for all hosts.
	await page.goto('/nodes/add');
	await page.getByLabel('Uses').fill(String(agents.length + packageHosts.length));
	await page.getByRole('button', { name: 'Create command' }).click();
	const command = (await page.locator('pre').textContent()) ?? '';
	expect(command).toContain(' export SERMON_ENROLLMENT_TOKEN=sme_');
	expect(command).toContain('sudo --preserve-env=SERMON_ENROLLMENT_TOKEN sh');

	// Two hosts trust Caddy's CA system-wide; one pins the intermediate CA and gets the variant
	// for servers without a public certificate, which checks install.sh by its checksum.
	const ca = caddyCA();
	await page.getByLabel('The server has no publicly trusted certificate', { exact: false }).check();
	await page
		.getByLabel('Fingerprint of the server certificate or a CA')
		.fill(ca.intermediateFingerprint);
	await expect(page.locator('pre')).toContainText('sha256sum -c -');
	const pinned = (await page.locator('pre').textContent()) ?? '';

	// Run the command from the UI on each host – only the address differs inside the network.
	const forCommand = (agent: (typeof agents)[number]) =>
		(agent.trust === 'system' ? command : pinned).replaceAll(
			new URL(baseURL ?? '').origin,
			inside
		) + ` --agent-url ${agentURL}`;

	// Counter-check of the supply chain: a modified binary is refused before anything is installed.
	const restore = tamperDownload();
	try {
		const refused = exec(agents[1].service, `${forCommand(agents[1])} 2>&1 || echo "exit=$?"`);
		expect(refused).toContain('signature check failed');
		expect(
			exec(agents[1].service, 'test -e /usr/local/bin/sermon-agent || echo absent').trim()
		).toBe('absent');
	} finally {
		restore();
	}

	const started = Date.now();
	for (const agent of agents) {
		if (agent.trust === 'system') {
			exec(agent.service, trustCA, ca.root);
		}
		// Without journald the agent reads busybox syslogd's files; they belong to wheel otherwise.
		const extra = agent.init === 'openrc' ? ' --grant-log-access' : '';
		const output = exec(agent.service, `${forCommand(agent)}${extra} 2>&1`);
		expect(output, `${agent.service}:\n${output}`).toContain('signature ok');
		expect(output).toContain('root helper installed');
		expect(serviceState(agent)).toBe('running');
	}
	// The root helper on every host, under systemd (socket activation) and OpenRC (M4-04).
	for (const agent of agents) {
		const manager = { debian: 'apt', ubuntu: 'apt', alpine: 'apk' }[agent.os as string] ?? 'dnf';
		expectHelperForSermonOnly(
			agent.service,
			'/usr/local/bin/sermon-agent',
			new RegExp(`package manager: ${manager}`)
		);
	}

	// OpenRC stops and starts the agent, which runs as sermon (M2-20).
	const alpine = agents.find((a) => a.init === 'openrc')!;
	exec(alpine.service, 'rc-service sermon-agent stop >/dev/null 2>&1');
	expect(serviceState(alpine)).toBe('stopped');
	exec(alpine.service, 'rc-service sermon-agent start >/dev/null 2>&1');
	expect(serviceState(alpine)).toBe('running');
	expect(exec(alpine.service, "ps -o user,args | grep '[s]ermon-agent run'")).toMatch(/^sermon\s/);

	// The wizard sees the first host; the fleet shows all of them with metrics in under 2 minutes.
	await expect(page.getByText(/Connected: /)).toBeVisible({ timeout: 60_000 });
	await page.goto('/fleet');
	const deadline = 120_000 - (Date.now() - started);
	await expect(page.getByRole('article')).toHaveCount(agents.length, { timeout: deadline });
	for (const agent of agents) {
		const tile = page.getByRole('article').filter({ hasText: agent.host });
		await expect(tile.getByRole('meter', { name: 'CPU' })).toBeVisible({
			timeout: 120_000 - (Date.now() - started)
		});
		// The host facts name the distribution (os-release ID).
		await expect(tile).toContainText(agent.os);
	}
	const elapsed = Math.round((Date.now() - started) / 1000);
	console.log(`${agents.length} hosts visible with metrics after ${elapsed} s`);

	// Updates (M4-07, M4-09): every host reports the two updates of the package sources of this
	// run (deploy/e2e/repos) through its root helper, with fresh sources, shortly after the start.
	// apt and dnf mark sermon-e2e-demo as security update, Alpine has no such metadata (O6).
	type FleetUpdates = {
		nodes?: {
			nodeId: string;
			hostname: string;
			status?: string;
			totalCount?: number;
			securityCount?: number;
			refreshed?: boolean;
			permissions?: { remoteUpdates?: boolean; remoteReboot?: boolean };
		}[];
	};
	const expectedUpdates = (agent: (typeof agents)[number]) =>
		agent.os === 'alpine'
			? { status: 'UPDATE_STATUS_UPDATES', totalCount: 2 }
			: { status: 'UPDATE_STATUS_SECURITY', totalCount: 2, securityCount: 1 };
	let fleetUpdates: FleetUpdates = {};
	await expect
		.poll(
			async () => {
				fleetUpdates = await call<FleetUpdates>(
					page.request,
					baseURL ?? '',
					'UpdateService/ListFleetUpdates',
					{}
				);
				return agents.map((agent) => {
					const n = (fleetUpdates.nodes ?? []).find((n) => n.hostname === agent.host);
					return {
						host: agent.host,
						status: n?.status,
						totalCount: n?.totalCount,
						...(agent.os === 'alpine' ? {} : { securityCount: n?.securityCount })
					};
				});
			},
			{ timeout: 180_000, intervals: [5_000] }
		)
		.toEqual(agents.map((agent) => ({ host: agent.host, ...expectedUpdates(agent) })));
	for (const n of (fleetUpdates.nodes ?? []).filter((n) =>
		agents.some((a) => a.host === n.hostname)
	)) {
		expect(n.refreshed, n.hostname).toBe(true);
		expect(n.permissions, n.hostname).toEqual({ remoteUpdates: true, selfUpdate: true });
	}
	const web01 = (fleetUpdates.nodes ?? []).find((n) => n.hostname === 'web-01')!;
	const nodeUpdates = await call<{
		packages?: { name: string; candidateVersion: string; security?: boolean }[];
	}>(page.request, baseURL ?? '', 'UpdateService/GetNodeUpdates', { nodeId: web01.nodeId });
	expect(nodeUpdates.packages).toEqual([
		expect.objectContaining({
			name: 'sermon-e2e-demo',
			candidateVersion: '2.0.0-1',
			security: true
		}),
		expect.objectContaining({ name: 'sermon-e2e-extra', candidateVersion: '1.1.0-1' })
	]);
	// The server derives series from the report (M4-16): web-01 has one security update and two
	// in all, written with its metrics for the rules and the charts.
	await expect
		.poll(
			async () => {
				const latest: Record<string, number | undefined> = {};
				for (const metric of ['sermon_updates_pending', 'sermon_updates_security_pending']) {
					const res = await call<{ series?: { points?: { avg?: number }[] }[] }>(
						page.request,
						baseURL ?? '',
						'MetricsService/QueryMetrics',
						{
							selector: { metric, nodeIds: [web01.nodeId] },
							from: new Date(Date.now() - 5 * 60_000).toISOString(),
							to: new Date().toISOString()
						}
					);
					latest[metric] = res.series?.[0]?.points?.at(-1)?.avg;
				}
				return latest;
			},
			{ timeout: 60_000, intervals: [5_000] }
		)
		.toEqual({ sermon_updates_pending: 2, sermon_updates_security_pending: 1 });
	console.log(
		`${agents.length} hosts reported their updates after ${Math.round((Date.now() - started) / 1000)} s`
	);
	// Patch compliance at a glance (M4-28): the updates dashboard shows every node with the
	// security update of this run's sources; Alpine has its updates without a security label (O6).
	await page.goto('/updates');
	const updateNodes = page.getByRole('table', { name: 'Nodes' });
	for (const agent of agents) {
		const row = updateNodes.getByRole('row', { name: new RegExp(`\\b${agent.host}\\b`) });
		if (agent.os === 'alpine') {
			await expect(row).toContainText('Updates');
			await expect(row).not.toContainText('Security updates');
		} else {
			await expect(row).toContainText('Security updates');
		}
	}
	await page.screenshot({ path: 'test-results/demo-updates.png', fullPage: true });
	// Its host links open the Updates tab; the story goes on from the fleet.
	await page.goto('/fleet');

	// Resource budget (M2-25, KONZEPT §4.1): < 1 % of a core and < 30 MiB RSS over 60 s under
	// systemd with the journal source, journalctl included. Two hosts nothing else touches measure
	// in the background while the demo goes on.
	const budget = repoScript('agent-budget.sh');
	const budgetHosts = agents.filter(
		(a) => a.service === 'agent-debian-12' || a.service === 'agent-rockylinux-9'
	);
	// Since M3-04 with log shipping: 20 journal lines per second during the measurement, each with
	// a secret the agent redacts before its buffer.
	const load = budgetHosts.map((a) =>
		execAsync(
			a.service,
			'for i in $(seq 1200); do logger -t budget-load "load line $i password=hunter2"; sleep 0.05; done'
		)
	);
	// Since M3-14 web-01 also has its live view open (a snapshot every 2 s) the whole time, in a
	// second tab; rocky-01 measures without one for comparison. A process with a secret in its
	// command line shows that the live view redacts like the logs.
	const liveHost = budgetHosts.find((a) => a.service === 'agent-debian-12')!;
	exec(
		liveHost.service,
		`systemd-run --quiet --unit=e2e-secret sh -c 'sleep 120; echo password=hunter2'`
	);
	const liveFleet = await call<{ nodes?: { nodeId: string; hostname: string }[] }>(
		page.request,
		baseURL ?? '',
		'FleetService/GetFleetSummary',
		{}
	);
	const liveNode = (liveFleet.nodes ?? []).find((n) => n.hostname === liveHost.host)!.nodeId;
	const viewer = await page.context().newPage();
	await viewer.goto('/fleet');
	const watching = watchProcesses(viewer, liveNode, 62);
	const measuring = budgetHosts.map((a) => execAsync(a.service, 'sh -s -- 60 1 30', budget));
	await page.screenshot({ path: 'test-results/demo-fleet.png', fullPage: true });

	// The node detail shows host facts and charts.
	await openNode(page, 'web-01');
	await expect(page.getByRole('heading', { level: 1, name: 'web-01' })).toBeVisible();
	const nodeURL = new URL(page.url()).pathname;
	await expect(page.getByText(/debian\s+12\s+·\s+\S+\s+·\s+Contact/)).toBeVisible();
	const cpu = page.getByRole('figure', { name: 'CPU by mode' });
	await expect(cpu.locator('canvas').first()).toBeVisible();
	// The 1-hour range comes from the database: the first 10-s windows arrive after ~20 s.
	await expect(cpu.getByText('No data in the selected time range.')).toHaveCount(0, {
		timeout: Math.max(5_000, 120_000 - (Date.now() - started))
	});
	console.log(`node detail with chart data after ${Math.round((Date.now() - started) / 1000)} s`);
	// With journald the source needs no notice (M2-31).
	await expect(page.getByText(/No security events|not verified/)).toHaveCount(0);
	await page.screenshot({ path: 'test-results/demo-node.png', fullPage: true });

	// Without journald anyone can write such lines (ADR 0025): twelve failed logins, forged by an
	// unprivileged user on the Alpine host, fire the brute-force alert – marked as unverified.
	exec(
		alpine.service,
		`for i in $(seq 12); do su nobody -s /bin/sh -c "logger -p auth.info -t sshd 'Failed password for root from 192.0.2.99 port 22 ssh2'"; done`
	);
	await page.goto('/alerts');
	const forged = page
		.getByRole('article')
		.filter({ hasText: 'edge-01' })
		.filter({ hasText: 'SSH brute force' });
	await expect(forged).toBeVisible({ timeout: 120_000 });
	await expect(forged.getByRole('note')).toContainText('Source not verified');
	await page.screenshot({ path: 'test-results/demo-unverified.png', fullPage: true });
	// Its node page names the source (M2-31): /var/log/messages, readable with --grant-log-access.
	await page.goto('/fleet');
	await openNode(page, 'edge-01');
	await expect(page.getByRole('status').filter({ hasText: 'not verified' })).toBeVisible();
	// The security dashboard (M3-17) with the real data: the forged address on top, marked as
	// unverified, the events of the node in its tab and the CSV of the filter.
	await page.goto('/security?range=1h');
	const topIPs = page.getByRole('region', { name: 'Top IPs of failed logins' });
	await expect(topIPs.getByRole('button', { name: 'Show events of 192.0.2.99' })).toBeVisible({
		timeout: 30_000
	});
	await expect(topIPs).toContainText('unverified');
	await topIPs.getByRole('button', { name: 'Show events of 192.0.2.99' }).click();
	await expect(page).toHaveURL(/net=192.0.2.99/);
	const securityRows = page.getByRole('table').getByRole('row');
	await expect(securityRows.filter({ hasText: 'edge-01' }).first()).toContainText('unverified');
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
	const csvDownload = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export as CSV' }).click();
	const csvFile = await csvDownload;
	const csvChunks: Buffer[] = [];
	for await (const chunk of await csvFile.createReadStream()) csvChunks.push(chunk as Buffer);
	const csvText = Buffer.concat(csvChunks).toString();
	expect(csvText.split('\r\n')[0]).toContain('occurred_at,received_at,node_id,hostname');
	expect(csvText).toMatch(/,edge-01,ssh\.login\.failed,root,192\.0\.2\.99,/);
	await page.screenshot({ path: 'test-results/demo-security.png', fullPage: true });

	// State collectors under the hardened unit (M2-22): every host reports whether its clock is
	// synchronised (adjtimex, allowed by the syscall filter), and a failed systemd unit fires an
	// alert with its name, which resolves once the unit is reset.
	const fleet = await call<{ nodes?: { nodeId: string; hostname: string }[] }>(
		page.request,
		baseURL ?? '',
		'FleetService/GetFleetSummary',
		{}
	);
	const nodeIds = (fleet.nodes ?? []).map((n) => n.nodeId);
	await expect
		.poll(
			async () => {
				const res = await call<{ series?: { nodeId: string }[] }>(
					page.request,
					baseURL ?? '',
					'MetricsService/QueryMetrics',
					{
						selector: { metric: 'sermon_time_synchronized', nodeIds },
						from: new Date(Date.now() - 10 * 60_000).toISOString(),
						to: new Date().toISOString()
					}
				);
				return new Set((res.series ?? []).map((s) => s.nodeId)).size;
			},
			{ timeout: 60_000 }
		)
		.toBe(agents.length);
	const unitHost = agents.find((a) => a.service === 'agent-debian-13')!;
	exec(unitHost.service, 'systemd-run --quiet --unit=e2e-backup false');
	await page.goto('/alerts');
	const unitAlert = page
		.getByRole('article')
		.filter({ hasText: unitHost.host })
		.filter({ hasText: 'e2e-backup.service' });
	await expect(unitAlert).toContainText('systemd unit failed', { timeout: 180_000 });
	// Firing after `for: 1m`; reset while pending, it would simply end without a resolution.
	await expect(unitAlert).toContainText('Warning', { timeout: 180_000 });
	exec(unitHost.service, 'systemctl reset-failed e2e-backup.service');
	// The agent reports 0 for the recovered unit: the alert resolves and leaves the list. Without
	// that 0 (missing data) it would keep firing.
	await expect(unitAlert).toHaveCount(0, { timeout: 120_000 });
	console.log(
		`failed unit alerted and resolved after ${Math.round((Date.now() - started) / 1000)} s`
	);

	// The budget holds; journalctl counts (agent and child). Counter-check: with the limits lowered
	// to nothing, the same measurement fails and names both.
	for (const [i, result] of (await Promise.all(measuring)).entries()) {
		console.log(`${budgetHosts[i].host}: ${result.output.trim()}`);
		expect(result.status, `${budgetHosts[i].host}:\n${result.output}`).toBe(0);
		expect(result.output).toMatch(/, [2-9] processes/);
	}
	// In the background from here on, as it takes web-02 away for minutes and the helper starts
	// a self-update at most every 5 minutes (T89): the steps below don't need web-02 (M4-28).
	const selfUpdating = (async () => {
		// Self-update (M4-18, ADR 0036) of web-02, installed by install.sh: a signed beta that doesn't
		// start is rolled back after 2 minutes, a working one stays. The helper checks the signature of
		// the release key and that each is newer than what runs.
		const selfUpdated = agents.find((a) => a.host === 'web-02')!;
		// The server knows how web-02's agent was installed and that it runs the stable release
		// (M4-19): nothing to update in its channel.
		const web02 = (
			await call<{ nodes?: { nodeId: string; hostname: string }[] }>(
				page.request,
				baseURL ?? '',
				'FleetService/GetFleetSummary',
				{}
			)
		).nodes!.find((n) => n.hostname === 'web-02')!;
		const agentInfo = () =>
			call<{ agent?: Record<string, string> }>(
				page.request,
				baseURL ?? '',
				'UpdateService/GetNodeUpdates',
				{
					nodeId: web02.nodeId
				}
			).then((r) => r.agent);
		expect(await agentInfo()).toEqual(
			expect.objectContaining({
				version: '0.0.1-e2e',
				installMethod: 'INSTALL_METHOD_SCRIPT',
				channel: 'AGENT_CHANNEL_STABLE',
				latest: '0.0.1-e2e'
			})
		);
		expect((await agentInfo())?.target ?? '').toBe('');
		const selfUpdateStarted = Date.now();
		const sha = exec(selfUpdated.service, 'sha256sum /usr/local/bin/sermon-agent').split(' ')[0];
		const selfUpdate = (version: string) =>
			ownerSQL(
				`INSERT INTO node_commands (org_id, id, node_id, kind, version, created_at, expires_at)
				 SELECT org_id, gen_random_uuid(), id, 4, '${version}', now(), now() + interval '15 minutes' FROM nodes WHERE hostname = 'web-02';
				 SELECT pg_notify('sermon_node_commands', id::text) FROM nodes WHERE hostname = 'web-02';`
			);
		const outcome = (version: string) =>
			ownerSQL(
				`SELECT coalesce(c.phase, 0) || ':' || coalesce(c.exit_code, -9) || ':' || c.result_reason FROM node_commands c
				 JOIN nodes n ON n.id = c.node_id WHERE n.hostname = 'web-02' AND c.kind = 4 AND c.version = '${version}'`
			).trim();
		publishBeta('0.0.2-broken', Buffer.from('#!/bin/sh\nexit 1\n'));
		selfUpdate('0.0.2-broken');
		await expect
			.poll(() => outcome('0.0.2-broken'), { timeout: 300_000, intervals: [5_000] })
			.toMatch(/^3:1:/);
		expect(
			ownerSQL(
				`SELECT c.output FROM node_commands c JOIN nodes n ON n.id = c.node_id WHERE n.hostname = 'web-02' AND c.version = '0.0.2-broken'`
			)
		).toContain('rolled back');
		expect(exec(selfUpdated.service, 'sha256sum /usr/local/bin/sermon-agent').split(' ')[0]).toBe(
			sha
		);
		console.log(
			`a broken self-update rolled back after ${Math.round((Date.now() - selfUpdateStarted) / 1000)} s`
		);
		// The helper starts a self-update at most every 5 minutes; the agent asks again every 30 s.
		const working = publishBeta('0.0.3-e2e');
		selfUpdate('0.0.3-e2e');
		await expect
			.poll(() => outcome('0.0.3-e2e'), { timeout: 480_000, intervals: [5_000] })
			.toMatch(/^2:0:/);
		expect(exec(selfUpdated.service, 'sha256sum /usr/local/bin/sermon-agent').split(' ')[0]).toBe(
			working
		);
		expect(exec(selfUpdated.service, 'cat /var/lib/sermon-helper/agent.minisig')).toContain(
			'version:0.0.3-e2e'
		);
		console.log(
			`web-02 updated itself after ${Math.round((Date.now() - selfUpdateStarted) / 1000)} s`
		);
		// The fetch made the server read the new beta: the updates page lists it.
		const releases = await call<{ releases?: { channel: string; version: string }[] }>(
			page.request,
			baseURL ?? '',
			'UpdateService/ListAgentReleases',
			{}
		);
		expect(releases.releases).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ channel: 'AGENT_CHANNEL_STABLE', version: '0.0.1-e2e' }),
				expect.objectContaining({ channel: 'AGENT_CHANNEL_BETA', version: '0.0.3-e2e' })
			])
		);
	})().then(
		() => undefined,
		(e: unknown) => e
	);

	// Updates through the root helper (M4-11, M4-12): a command for Debian, Rocky and Alpine reaches
	// the agent over its session (NOTIFY), the helper installs the updates of this run's package
	// sources, the result comes back, and the next report has nothing left to update.
	const updated = agents.filter((a) => ['web-01', 'app-01', 'edge-01'].includes(a.host));
	const updatedIds = updated.map(
		(a) => `'${(fleetUpdates.nodes ?? []).find((n) => n.hostname === a.host)!.nodeId}'`
	);
	ownerSQL(
		`INSERT INTO node_commands (org_id, id, node_id, kind, scope, created_at, expires_at)
		 SELECT org_id, gen_random_uuid(), id, 2, 2, now(), now() + interval '15 minutes' FROM nodes WHERE id IN (${updatedIds.join(',')});
		 SELECT pg_notify('sermon_node_commands', id::text) FROM nodes WHERE id IN (${updatedIds.join(',')});`
	);
	const runStarted = Date.now();
	await expect
		.poll(
			() =>
				ownerSQL(
					`SELECT string_agg(n.hostname || ':' || coalesce(c.phase, 0) || ':' || coalesce(c.exit_code, -9), ',' ORDER BY n.hostname)
					 FROM node_commands c JOIN nodes n ON n.id = c.node_id WHERE c.kind = 2`
				).trim(),
			{ timeout: 240_000, intervals: [5_000] }
		)
		.toBe('app-01:2:0,edge-01:2:0,web-01:2:0');
	const output = ownerSQL(
		`SELECT c.output FROM node_commands c JOIN nodes n ON n.id = c.node_id WHERE n.hostname = 'web-01' AND c.kind = 2`
	);
	expect(output).toContain('sermon-e2e-demo');
	console.log(
		`updates installed on ${updated.length} hosts after ${Math.round((Date.now() - runStarted) / 1000)} s`
	);
	await expect
		.poll(
			async () => {
				const fleet = await call<FleetUpdates>(
					page.request,
					baseURL ?? '',
					'UpdateService/ListFleetUpdates',
					{}
				);
				return updated.map(
					(a) => (fleet.nodes ?? []).find((n) => n.hostname === a.host)?.status ?? 'none'
				);
			},
			{ timeout: 240_000, intervals: [10_000] }
		)
		.toEqual(updated.map(() => 'UPDATE_STATUS_CURRENT'));
	console.log(
		`the next reports show nothing to update after ${Math.round((Date.now() - runStarted) / 1000)} s`
	);

	// Updates by hand (M4-14) come with the passkey demo (M4-28): db-01 keeps its updates for the
	// rollout of patch.demo.ts, where it vetoes them.

	// The live view ran the whole time: first offline until the agent's stream started, then a
	// snapshot every 2 s with the host's processes, the command line redacted (M3-14).
	const live = await watching;
	await viewer.close();
	console.log(`live view of ${liveHost.host}: ${live.snapshots} snapshots in 62 s`);
	expect(live.status, JSON.stringify(live)).toBe(200);
	expect(live.refused).toBe('');
	expect(live.snapshots).toBeGreaterThanOrEqual(25);
	const agentProcess = live.processes.find((p) => p.name === 'sermon-agent');
	expect(agentProcess?.user).toBe('sermon');
	expect(agentProcess?.unit).toBe('sermon-agent.service');
	// The unit holds the shell with the secret and its sleep.
	const secret = live.processes.find(
		(p) => p.unit === 'e2e-secret.service' && p.cmdline?.includes('password')
	);
	expect(secret?.cmdline).toContain('password=***');
	expect(JSON.stringify(live.processes)).not.toContain('hunter2');
	expect(live.processes.some((p) => p.pid === 1 && p.user === 'root')).toBe(true);
	// The process tab of the node page against the real agent (M3-15): the agent as sermon, a
	// secret in a command line redacted in the details, axe with real data.
	exec(
		liveHost.service,
		`systemd-run --quiet --unit=e2e-secret-ui sh -c 'sleep 120; echo password=hunter2'`
	);
	await page.goto(`/nodes/${liveNode}`);
	await page.getByRole('tab', { name: 'Processes (live)' }).click();
	const procs = page.getByRole('region', { name: 'Processes' });
	await expect(procs.getByRole('button', { name: /^Details of sermon-agent, PID/ })).toBeVisible({
		timeout: 30_000
	});
	await expect(page.getByText('Live, updated every 2 seconds')).toBeVisible();
	await page.getByLabel('User').selectOption('sermon');
	await expect(procs.getByRole('button', { name: /^Details of sermon-agent, PID/ })).toBeVisible();
	await page.getByLabel('User').selectOption('');
	await page.getByLabel('Regex').fill('password=');
	await procs.getByRole('button', { name: /^Details of sh, PID/ }).click();
	const details = page.getByRole('dialog');
	await expect(details.locator('pre')).toContainText('password=***');
	await expect(details.getByText('e2e-secret-ui.service')).toBeVisible();
	await expect(page.getByText('hunter2')).toHaveCount(0);
	expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual(
		[]
	);
	await page.screenshot({ path: 'test-results/demo-process-details.png' });
	await page.keyboard.press('Escape');
	await page.getByLabel('Regex').fill('');
	await page.getByLabel('Tree view').check();
	// From the second snapshot on, the agent measures the CPU shares.
	const agentRow = procs.locator('tr', {
		has: page.getByRole('button', { name: /^Details of sermon-agent, PID/ })
	});
	await expect(agentRow.locator('td').nth(4)).toHaveText(/\d\s?%/, { timeout: 10_000 });
	await expect(
		page
			.getByRole('region', { name: 'Overview of the host' })
			.getByText(/\d\s?%/)
			.first()
	).toBeVisible();
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
	await page.screenshot({ path: 'test-results/demo-processes.png', fullPage: true });
	await Promise.all(load);
	// The agents shipped the load lines, redacted (their own metrics, M3-04).
	for (const host of budgetHosts) {
		const counter = (metric: string) =>
			Number(
				ownerSQL(`SELECT coalesce(max(r.max), 0) FROM metrics_raw r JOIN series s ON s.id = r.series_id
					JOIN nodes n ON n.id = s.node_id WHERE n.hostname = '${host.host}' AND s.metric = '${metric}'`).trim()
			);
		await expect
			.poll(() => counter('sermon_agent_logs_redacted_entries'), { timeout: 60_000 })
			.toBeGreaterThanOrEqual(1000);
		expect(counter('sermon_agent_logs_sent_entries')).toBeGreaterThanOrEqual(1000);
		expect(counter('sermon_agent_logs_dropped_entries')).toBe(0);
		// …and they are in Loki (M3-07), in the tenant of the node's organization, redacted. Loki
		// has no port: asked from the database container on the same internal network.
		const [nodeID, orgID] = ownerSQL(`SELECT id, org_id FROM nodes WHERE hostname = '${host.host}'`)
			.trim()
			.split('|');
		const query = encodeURIComponent(`{node_id="${nodeID}"} |= "load line"`);
		const lokiLines = (tenant: string) =>
			exec(
				'postgres',
				`wget -qO- --header 'X-Scope-OrgID: ${tenant}' 'http://loki:3100/loki/api/v1/query_range?query=${query}&limit=5000&since=1h'`
			);
		await expect
			.poll(() => (lokiLines(orgID).match(/load line \d+ password=\*\*\*/g) ?? []).length, {
				timeout: 60_000
			})
			.toBeGreaterThanOrEqual(1000);
		const stored = lokiLines(orgID);
		expect(stored).not.toContain('hunter2');
		expect(stored).toContain('budget-load');
		// Another organization's tenant sees none of it.
		expect(lokiLines('00000000-0000-7000-8000-000000000000')).not.toContain('load line');
	}
	// The log explorer shows them (M3-11): filtered by text, redacted, and live a line logged on
	// the host just now.
	const logHost = budgetHosts[0];
	await page.goto('/logs?range=15m&q=load+line');
	const logLines = page.getByRole('region', { name: 'Lines' });
	await expect(logLines.getByText(/load line \d+ password=\*\*\*/).first()).toBeVisible({
		timeout: 30_000
	});
	await expect(page.getByText('hunter2')).toHaveCount(0);
	await page.getByLabel('Text').fill('e2e live tail');
	await page
		.getByRole('form', { name: 'Log filters' })
		.getByRole('button', { name: 'Search' })
		.click();
	await expect(page).toHaveURL(/q=e2e\+live\+tail/);
	await page.getByRole('button', { name: 'Live' }).click();
	await expect(page.getByText('Live: new lines appear at the top.')).toBeVisible({
		timeout: 30_000
	});
	const stamp = `e2e live tail ${Date.now()}`;
	exec(logHost.service, `logger -t e2e-live '${stamp}'`);
	await expect(logLines.getByText(stamp)).toBeVisible({ timeout: 30_000 });
	await page.getByRole('button', { name: 'Stop live' }).click();

	const lowered = await execAsync(budgetHosts[0].service, 'sh -s -- 3 0 1', budget);
	expect(lowered.status, lowered.output).toBe(1);
	expect(lowered.output).toContain('CPU over budget');
	expect(lowered.output).toContain('memory over budget');

	// Signed packages (M2-21) from the server's repository (M4-20): install.sh --repo sets up the
	// source with its key, the package manager installs agent and helper, the script enrolls and
	// starts. A repository whose indexes another key signed is refused first, on every manager.
	const fromRepo = `${command.replaceAll(new URL(baseURL ?? '').origin, inside)} --agent-url ${agentURL} --repo`;
	const versionsOf = (host: (typeof packageHosts)[number]) =>
		exec(host.service, host.versions).trim().split(/\s+/);
	publishAgentRepo('forged');
	for (const host of packageHosts) {
		exec(host.service, trustCA, ca.root);
		const refused = exec(host.service, `(${fromRepo}) 2>&1 || echo "exit=$?"`);
		expect(refused, host.service).toContain(host.refused);
		expect(refused).toMatch(/exit=1$/m);
		expect(
			exec(host.service, 'test -e /usr/bin/sermon-agent || echo none').trim(),
			host.service
		).toBe('none');
	}
	publishAgentRepo('current');
	for (const host of packageHosts) {
		exec(host.service, `(${fromRepo}) 2>&1`);
		expect(serviceState(host)).toBe('running');
		expect(versionsOf(host), host.service).toEqual(Array(2).fill(`0.0.1-${host.release}`));
		// The package sermon-helper came along and started on its own (M4-04).
		expectHelperForSermonOnly(
			host.service,
			'/usr/bin/sermon-agent',
			/package manager: (apt|dnf|apk)/
		);
	}
	await page.goto('/fleet');
	for (const host of packageHosts) {
		const tile = page.getByRole('article').filter({ hasText: host.host });
		await expect(tile.getByRole('meter', { name: 'CPU' })).toBeVisible({ timeout: 60_000 });
	}
	// A new version through the package manager (M4-20): the repository offers 0.0.2, an update of
	// all packages through the helper installs it; agent and helper restart, the run's result still
	// comes back.
	publishAgentRepo('next');
	const pkgIds = (
		await call<{ nodes?: { nodeId: string; hostname: string }[] }>(
			page.request,
			baseURL ?? '',
			'FleetService/GetFleetSummary',
			{}
		)
	)
		.nodes!.filter((n) => packageHosts.some((h) => h.host === n.hostname))
		.map((n) => `'${n.nodeId}'`);
	expect(pkgIds).toHaveLength(packageHosts.length);
	ownerSQL(
		`INSERT INTO node_commands (org_id, id, node_id, kind, scope, created_at, expires_at)
		 SELECT org_id, gen_random_uuid(), id, 2, 2, now(), now() + interval '15 minutes' FROM nodes WHERE id IN (${pkgIds.join(',')});
		 SELECT pg_notify('sermon_node_commands', id::text) FROM nodes WHERE id IN (${pkgIds.join(',')});`
	);
	const upgradeStarted = Date.now();
	const packageRuns = (columns: string) =>
		ownerSQL(
			`SELECT string_agg(n.hostname || ':' || ${columns}, ',' ORDER BY n.hostname)
			 FROM node_commands c JOIN nodes n ON n.id = c.node_id WHERE c.kind = 2 AND n.hostname LIKE 'pkg-%'`
		).trim();
	// Until every run has ended (phase 2 and up); a failed one says why at once (V1.1-18).
	await expect
		.poll(() => packageRuns('(coalesce(c.phase, 0) >= 2)'), {
			timeout: 300_000,
			intervals: [5_000]
		})
		.toBe('pkg-01:true,pkg-02:true,pkg-03:true');
	expect(
		packageRuns("coalesce(c.phase, 0) || ':' || coalesce(c.exit_code, -9)"),
		packageRuns("coalesce(c.result_reason, '') || ' ' || right(coalesce(c.output, ''), 2000)")
	).toBe('pkg-01:2:0,pkg-02:2:0,pkg-03:2:0');
	for (const host of packageHosts) {
		expect(versionsOf(host), host.service).toEqual(Array(2).fill(`0.0.2-${host.release}`));
		expect(serviceState(host)).toBe('running');
	}
	console.log(
		`the package manager updated the agent to 0.0.2 after ${Math.round((Date.now() - upgradeStarted) / 1000)} s`
	);
	// install.sh --uninstall (V1-28): without --yes it only lists what it would remove; with it the
	// package manager removes the packages (their scripts stop the services), then the script removes
	// configuration, data, the repository with its keys and the user sermon.
	const uninstall = `curl -fsSL --proto '=https' ${inside}/install.sh | sh -s -- --uninstall`;
	const listed = exec(packageHosts[0].service, `(${uninstall}) 2>&1 || echo "exit=$?"`);
	expect(listed).toContain('/etc/sermon');
	expect(listed).toContain('/etc/apt/sources.list.d/sermon.sources');
	expect(listed).toMatch(/nothing removed – confirm with --yes[\s\S]*exit=1/);
	expect(serviceState(packageHosts[0])).toBe('running');
	for (const host of packageHosts) {
		const removed = exec(host.service, `(${uninstall} --yes) 2>&1`);
		expect(removed, host.service).toContain('delete the node in SerMon');
		expect(
			exec(host.service, "grep -ls '[s]ermon-agent' /proc/[0-9]*/cmdline | wc -l").trim()
		).toBe('0');
		expect(
			exec(
				host.service,
				'for p in /usr/bin/sermon-agent /var/lib/sermon-agent /usr/bin/sermon-helper /var/lib/sermon-helper /run/sermon/helper.sock /etc/sermon /etc/apt/sources.list.d/sermon.sources /etc/yum.repos.d/sermon.repo /usr/share/keyrings/sermon-archive-keyring.asc /etc/pki/rpm-gpg/RPM-GPG-KEY-sermon; do test ! -e $p || echo $p; done; ls /etc/apk/keys/sermon-* 2>/dev/null; grep -s sermon.test /etc/apk/repositories; id sermon 2>/dev/null; true'
			).trim(),
			host.service
		).toBe('');
	}
	console.log(
		`packages installed, reporting and uninstalled after ${Math.round((Date.now() - started) / 1000)} s`
	);

	// Tenant isolation: the superadmin creates Org B; its admin sees none of Alpha's nodes. In
	// production the first admin's link goes out by mail only (M1-39).
	const created = await call<{ invitationToken?: string; invitationEmailed?: boolean }>(
		page.request,
		baseURL ?? '',
		'OrganizationService/CreateOrganization',
		{
			name: 'Beta AG',
			adminEmail: other.email
		}
	);
	expect(created.invitationToken ?? '').toBe('');
	expect(created.invitationEmailed).toBe(true);
	const link = await invitationLink(other.email);
	expect(new URL(link).origin).toBe(new URL(baseURL ?? '').origin);
	const context = await browser.newContext({ ignoreHTTPSErrors: true });
	const bea = await context.newPage();
	await bea.goto(link);
	await bea.getByLabel('Name', { exact: true }).fill(other.name);
	await bea.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await bea.getByLabel('Repeat password').fill(PASSWORD);
	await bea.getByRole('button', { name: 'Create account and join' }).click();
	await expect(bea).toHaveURL(/\/login\?reason=invited/);
	await login(bea, other.email);
	await expect(bea.getByRole('heading', { name: 'No nodes yet' })).toBeVisible();
	// …and none of Alpha's logs (M3-11).
	await bea.goto('/logs?range=24h&q=load+line');
	await expect(bea.getByText('No nodes yet. As soon as an agent runs')).toBeVisible();
	await expect(bea.getByText(/load line \d+/)).toHaveCount(0);
	await bea.goto(nodeURL);
	await expect(bea.getByRole('heading', { name: 'Node not found' })).toBeVisible();
	const summary = await call<{ nodes?: unknown[] }>(
		bea.request,
		baseURL ?? '',
		'FleetService/GetFleetSummary',
		{}
	);
	expect(summary.nodes ?? []).toHaveLength(0);
	await context.close();

	// With FULL=1 (M4-28): the budget during a listing, last – the helper refreshes at most every
	// 5 minutes (T89), by now the last refresh is long enough ago.
	if (full) {
		// Resource budget during a listing (M4-29): the agent asks its root helper for the updates
		// with fresh sources while both are measured. The helper refreshes at most every 5 minutes
		// (T89), so the hosts' last listing must be older. The helper is measured on its own (no
		// descendant of the agent; apt and dnf count as its children): while it lists on the two
		// hosts, and on dev-01, which lists nothing. Its numbers are documented, its limits only
		// guard against the absurd.
		type Listed = { nodes?: { nodeId: string; hostname: string; collectedAt?: string }[] };
		const listed = async () =>
			(
				(await call<Listed>(page.request, baseURL ?? '', 'UpdateService/ListFleetUpdates', {}))
					.nodes ?? []
			).filter((n) => budgetHosts.some((a) => a.host === n.hostname));
		const lastListing = async () =>
			Math.max(...(await listed()).map((n) => Date.parse(n.collectedAt ?? '0')));
		await expect
			.poll(async () => Date.now() - (await lastListing()), {
				timeout: 360_000,
				intervals: [10_000]
			})
			.toBeGreaterThan(330_000);
		const listingStarted = Date.now();
		const idleHelper = agents.find((a) => a.service === 'agent-fedora-44')!;
		const listingAgents = budgetHosts.map((a) => execAsync(a.service, 'sh -s -- 60 1 30', budget));
		const listingHelpers = [...budgetHosts, idleHelper].map((a) =>
			execAsync(a.service, 'sh -s -- 60 200 500 helper', budget)
		);
		for (const n of await listed()) {
			await call(page.request, baseURL ?? '', 'UpdateService/RefreshUpdateInfo', {
				nodeId: n.nodeId
			});
		}
		for (const [i, result] of (await Promise.all(listingAgents)).entries()) {
			console.log(`${budgetHosts[i].host} (listing): ${result.output.trim()}`);
			expect(result.status, `${budgetHosts[i].host}:\n${result.output}`).toBe(0);
		}
		const helperHosts = [
			...budgetHosts.map((a) => `${a.host} (listing)`),
			`${idleHelper.host} (no listing)`
		];
		for (const [i, result] of (await Promise.all(listingHelpers)).entries()) {
			console.log(`${helperHosts[i]}: ${result.output.trim()}`);
			expect(result.status, `${helperHosts[i]}:\n${result.output}`).toBe(0);
		}
		// The listing happened in the window: both reports are newer than its start.
		await expect
			.poll(
				async () =>
					(await listed()).map((n) => Date.parse(n.collectedAt ?? '0') >= listingStarted - 5_000),
				{ timeout: 60_000, intervals: [5_000] }
			)
			.toEqual(budgetHosts.map(() => true));
	}

	const failed = await selfUpdating;
	if (failed) throw failed;
});
