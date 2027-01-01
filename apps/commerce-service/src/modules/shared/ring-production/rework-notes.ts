import type { V3Client } from '../v3-client';

/** What a Manager decided about an order whose delivery failed; Ordering writes it. */
export const DELIVERY_FAILURE_DECIDED = 'ORDER_DELIVERY_FAILURE_RESOLVED';
/** The customer did not take the rings in the store. */
export const RINGS_REFUSED = 'ORDER_RINGS_REFUSED';

export interface ReworkNote {
  readonly ringItemIds: readonly string[];
  readonly note: string;
  readonly decidedAt: Date;
  /** The parcel was lost, so all of it is made again. Else the customer did not take it. */
  readonly isLost: boolean;
}

/** Why rings of these orders are worked on again, the last decision first. */
export async function readReworkNotes(
  db: V3Client,
  orderIds: readonly string[],
): Promise<ReworkNote[]> {
  if (!orderIds.length) return [];
  const rows = await db.audit_events.findMany({
    where: {
      entity_type: 'orders',
      entity_id: { in: [...orderIds] },
      action: { in: [DELIVERY_FAILURE_DECIDED, RINGS_REFUSED] },
      changes: { path: ['resolved_as'], equals: 'REWORK' },
    },
    select: { changes: true, created_at: true },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  return rows.map(({ changes, created_at }) => {
    const said = changes as {
      ring_item_ids: string[];
      note: string;
      parcel_lost?: boolean;
    };
    return {
      ringItemIds: said.ring_item_ids,
      note: said.note,
      decidedAt: created_at,
      isLost: said.parcel_lost === true,
    };
  });
}
