import { ConnectError, Code } from '@connectrpc/connect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { resetServerVersion, systemApi } from '#lib/api/system.js';
import { switchLocale } from '#lib/i18n/locale.svelte.js';
import { sessionState } from '#lib/stores/session.svelte.js';
import { fakeSession } from '#lib/test/fakes.js';
import ServerVersion from './ServerVersion.svelte';

describe('ServerVersion', () => {
	beforeEach(() => {
		switchLocale('en');
		resetServerVersion();
		sessionState.current = fakeSession('Alpha');
	});
	afterEach(() => {
		vi.restoreAllMocks();
		sessionState.current = undefined;
	});

	it('shows the version of the server', async () => {
		vi.spyOn(systemApi, 'getVersion').mockResolvedValue({ version: '1.0.0-rc.6' } as never);
		render(ServerVersion, { delay: 0 });

		await expect.element(page.getByText('SerMon 1.0.0-rc.6')).toBeVisible();
	});

	it('asks the server once for both navigations', async () => {
		const get = vi.spyOn(systemApi, 'getVersion').mockResolvedValue({ version: '1.2.3' } as never);
		render(ServerVersion, { delay: 0 });
		render(ServerVersion, { delay: 0 });

		await expect.poll(() => page.getByText('SerMon 1.2.3').elements()).toHaveLength(2);
		expect(get).toHaveBeenCalledTimes(1);
	});

	it('shows nothing when the server does not answer, and asks again next time', async () => {
		const get = vi
			.spyOn(systemApi, 'getVersion')
			.mockRejectedValueOnce(new ConnectError('down', Code.Unavailable))
			.mockResolvedValueOnce({ version: '1.2.3' } as never);
		const first = await render(ServerVersion, { delay: 0 });
		await expect.poll(() => get.mock.calls.length).toBe(1);
		expect(page.getByText(/SerMon/).elements()).toHaveLength(0);
		await first.unmount();

		render(ServerVersion, { delay: 0 });
		await expect.element(page.getByText('SerMon 1.2.3')).toBeVisible();
	});

	it('waits until after the first paint', async () => {
		const get = vi.spyOn(systemApi, 'getVersion').mockResolvedValue({ version: '1.2.3' } as never);
		render(ServerVersion, { delay: 200 });
		await new Promise((r) => setTimeout(r, 50));
		expect(get).not.toHaveBeenCalled();
		await expect.element(page.getByText('SerMon 1.2.3')).toBeVisible();
	});

	// The server answers only full sessions: not while the second factor must be set up.
	it('does not ask while the second factor must be set up', async () => {
		sessionState.current = { ...fakeSession('Alpha'), secondFactorSetupRequired: true };
		const get = vi.spyOn(systemApi, 'getVersion').mockResolvedValue({ version: '1.2.3' } as never);
		render(ServerVersion, { delay: 0 });
		await new Promise((r) => setTimeout(r, 50));
		expect(get).not.toHaveBeenCalled();

		sessionState.current = fakeSession('Alpha');
		await expect.element(page.getByText('SerMon 1.2.3')).toBeVisible();
	});
});
