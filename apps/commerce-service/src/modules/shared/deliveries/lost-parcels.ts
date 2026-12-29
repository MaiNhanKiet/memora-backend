import type { Prisma } from '../../../../generated/prisma/client';

/**
 * What a Manager wrote when the parcel of a failed delivery was settled. `returned_at` is when: a lost
 * parcel has one too, so its trip can be closed and its order can go on. Only this row says LOST.
 */
export const PARCEL_SETTLED = 'DELIVERY_RETURNED';

/** Those of the deliveries whose rings do not come back. */
export async function readLostParcels(
  db: Pick<Prisma.TransactionClient, 'audit_events'>,
  deliveryIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (!deliveryIds.length) return new Set();
  const rows = await db.audit_events.findMany({
    where: {
      entity_type: 'deliveries',
      entity_id: { in: [...deliveryIds] },
      action: PARCEL_SETTLED,
      changes: { path: ['condition'], equals: 'LOST' },
    },
    select: { entity_id: true },
  });
  return new Set(rows.map((row) => row.entity_id!));
}

/** How everybody sees it: either the rings are in the store since then, or they are lost since then. */
export function settledTimes(
  settledAt: Date | undefined,
  isLost: boolean,
): { readonly returnedAt?: string; readonly lostAt?: string } {
  const at = settledAt?.toISOString();
  return isLost ? { lostAt: at } : { returnedAt: at };
}
