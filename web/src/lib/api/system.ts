/**
 * Client of the instance information (V1-37). Apart from #lib/api/client.js: the sidebar loads
 * it after the first paint.
 */
import { client } from './client.js';
import { SystemService } from './gen/sermon/web/v1/system_pb.js';

export const systemApi = client(SystemService);

let pending: Promise<string> | undefined;

/** The server's version, asked for once per page load; a failed answer is asked for again. */
export function serverVersion(): Promise<string> {
	pending ??= systemApi.getVersion({}).then(
		(res) => res.version,
		(error: unknown) => {
			pending = undefined;
			throw error;
		}
	);
	return pending;
}

/** Forgets the version (tests). */
export function resetServerVersion(): void {
	pending = undefined;
}
