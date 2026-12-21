import { create } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { DeliverySchema, DeliveryStatus } from '#lib/api/gen/sermon/web/v1/notification_pb.js';
import { REFRESH_FAST, REFRESH_SLOW } from '#lib/stores/refresh.svelte.js';
import { deliveriesRefresh, mergeDeliveries } from './deliveries.js';

const d = (id: bigint, status = DeliveryStatus.SENT) => create(DeliverySchema, { id, status });
const ids = (list: { id: bigint }[]) => list.map((x) => x.id);

describe('mergeDeliveries', () => {
	it('takes the fresh first page and keeps older pages loaded before', () => {
		const shown = [d(5n, DeliveryStatus.PENDING), d(4n), d(3n), d(2n), d(1n)];
		const fresh = [d(7n), d(6n), d(5n), d(4n)];

		const merged = mergeDeliveries(fresh, shown);

		expect(ids(merged)).toEqual([7n, 6n, 5n, 4n, 3n, 2n, 1n]);
		expect(merged[2].status).toBe(DeliveryStatus.SENT);
	});

	it('is the fresh page when nothing older was loaded', () => {
		expect(ids(mergeDeliveries([d(2n), d(1n)], [d(1n)]))).toEqual([2n, 1n]);
		expect(ids(mergeDeliveries([], [d(1n)]))).toEqual([]);
	});
});

describe('deliveriesRefresh', () => {
	it('refreshes fast while a delivery waits or is being sent', () => {
		expect(deliveriesRefresh([d(2n), d(1n, DeliveryStatus.PENDING)])).toBe(REFRESH_FAST);
		expect(deliveriesRefresh([d(1n, DeliveryStatus.SENDING)])).toBe(REFRESH_FAST);
	});

	it('refreshes slowly otherwise', () => {
		expect(deliveriesRefresh([d(2n), d(1n, DeliveryStatus.FAILED)])).toBe(REFRESH_SLOW);
		expect(deliveriesRefresh([])).toBe(REFRESH_SLOW);
	});
});
