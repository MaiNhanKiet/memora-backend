import type { DeliveryShift, DeliveryState } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { dayOf } from '../../../shared/deliveries/delivery-days';
import { readLostParcels } from '../../../shared/deliveries/lost-parcels';
import type { StoredDelivery } from '../domain/stored-order';

/** From then on the customer knows the time. */
const ANNOUNCED: ReadonlySet<string | undefined> = new Set([
  'PUBLISHED',
  'IN_PROGRESS',
  'CLOSED',
]);

/** Of each order the newest first, without those that were cancelled. */
export async function storedDeliveries(
  client: Pick<Prisma.TransactionClient, 'deliveries' | 'audit_events'>,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, StoredDelivery[]>> {
  const rows = await client.deliveries.findMany({
    where: { order_id: { in: [...orderIds] }, status: { not: 'CANCELLED' } },
    include: {
      delivery_trips: { select: { id: true, trip_code: true, status: true } },
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  const lost = await readLostParcels(
    client,
    rows.filter((row) => row.returned_at).map(({ id }) => id),
  );
  const deliveries = new Map<string, StoredDelivery[]>(
    orderIds.map((orderId) => [orderId, []]),
  );
  for (const row of rows) {
    deliveries.get(row.order_id)?.push({
      id: row.id,
      deliveryDate: dayOf(row.delivery_date),
      shift: row.shift as DeliveryShift,
      status: row.status as DeliveryState,
      holdExpiresAt:
        row.status === 'HOLD' ? (row.hold_expires_at ?? undefined) : undefined,
      trip: row.delivery_trips
        ? { id: row.delivery_trips.id, code: row.delivery_trips.trip_code }
        : undefined,
      announcedAt: ANNOUNCED.has(row.delivery_trips?.status)
        ? (row.estimated_arrival_at ?? undefined)
        : undefined,
      deliveredAt: row.delivered_at ?? undefined,
      failureReason: row.failure_reason ?? undefined,
      faultParty: row.fault_party ?? undefined,
      returnedAt: row.returned_at ?? undefined,
      isLost: lost.has(row.id),
    });
  }
  return deliveries;
}

export async function deliveriesOf(
  client: Pick<Prisma.TransactionClient, 'deliveries' | 'audit_events'>,
  orderId: string,
): Promise<StoredDelivery[]> {
  return (await storedDeliveries(client, [orderId])).get(orderId) ?? [];
}
