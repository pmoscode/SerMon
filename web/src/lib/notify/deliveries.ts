import { DeliveryStatus, type Delivery } from '#lib/api/gen/sermon/web/v1/notification_pb.js';
import { REFRESH_FAST, REFRESH_SLOW } from '#lib/stores/refresh.svelte.js';

/**
 * The delivery log after a background refresh of its first page (V1.1-10): the fresh page, then the
 * older entries loaded before with "load more" (newest first, by id).
 */
export function mergeDeliveries(fresh: Delivery[], shown: Delivery[]): Delivery[] {
	const oldest = fresh.at(-1)?.id;
	if (oldest === undefined) return [];
	return [...fresh, ...shown.filter((x) => x.id < oldest)];
}

/** Fast while a delivery waits or is being sent, so its outcome shows soon. */
export function deliveriesRefresh(deliveries: Delivery[]): number {
	const open = deliveries.some(
		(x) => x.status === DeliveryStatus.PENDING || x.status === DeliveryStatus.SENDING
	);
	return open ? REFRESH_FAST : REFRESH_SLOW;
}
