import type { Prisma } from '../../../../../generated/prisma/client';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { timeNotice, type Arrival, type ToldTime } from '../domain/told-times';

/** What a customer heard is written here: the row of the delivery loses its time with its trip. */
const TOLD = { action: 'DELIVERY_TIME_ANNOUNCED', entityType: 'deliveries' };

/** The shipper said it shortly before coming. The marker that it was said, and a time the customer heard. */
export const SOON = { action: 'DELIVERY_ARRIVING', entityType: 'deliveries' };

/** The customers who have to hear of it. They count as told now. */
export async function takeTimesToTell(
  tx: Prisma.TransactionClient,
  arrivals: readonly Arrival[],
  actorUserId: string,
): Promise<ToldTime[]> {
  const rows = await tx.audit_events.findMany({
    where: {
      action: { in: [TOLD.action, SOON.action] },
      entity_type: TOLD.entityType,
      entity_id: { in: arrivals.map(({ deliveryId }) => deliveryId) },
    },
    select: { entity_id: true, changes: true },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
  });
  // The last one of each stays.
  const told = new Map(
    rows.map((row) => [row.entity_id, new Date(readTime(row.changes))]),
  );
  const result: ToldTime[] = [];
  for (const arrival of arrivals) {
    const { deliveryId, arrivesAt } = arrival;
    const before = told.get(deliveryId);
    const kind = timeNotice(arrivesAt, before);
    if (!kind) continue;
    await recordAudit(tx, {
      ...TOLD,
      actorUserId,
      entityId: deliveryId,
      changes: {
        estimated_arrival_at: [
          before?.toISOString() ?? null,
          arrivesAt.toISOString(),
        ],
      },
    });
    result.push({ ...arrival, kind });
  }
  return result;
}

function readTime(changes: unknown): string {
  return (changes as { estimated_arrival_at: [string | null, string] })
    .estimated_arrival_at[1];
}
