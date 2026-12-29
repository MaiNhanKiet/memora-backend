import { Prisma } from '../../../../generated/prisma/client';
import type { V3Client } from '../v3-client';

/** What the order says about the Digital Memory of a ring. */
export interface WantedMemory {
  readonly ringItemId: string;
  /** The customer asked for one, and the ring has a fingerprint or a sound wave (MEM-01). */
  readonly hasMemory: boolean;
  readonly status: 'DRAFT' | 'ACTIVE' | 'DISABLED';
}

const UUID = '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';

/**
 * The rings of orders that were paid at least once, by id. A cancelled order and a ring that was paid back
 * end the memory; a ring that is made again keeps it, because it stays the same ring.
 */
export function wantedMemories(
  db: V3Client,
  filter: Prisma.Sql,
  limit: number,
): Promise<WantedMemory[]> {
  return db.$queryRaw<WantedMemory[]>`
    SELECT r.id AS "ringItemId",
      coalesce(d.design_config->'memory_enabled' = 'true'::jsonb, false)
        AND EXISTS (
          SELECT 1 FROM personalization.ring_engravings e
          WHERE e.ring_item_id = r.id
            AND e.engraving_type IN ('FINGERPRINT', 'SOUNDWAVE')
        ) AS "hasMemory",
      CASE
        WHEN o.status IN ('CANCELLED', 'REFUND_PENDING') OR EXISTS (
          SELECT 1 FROM after_sales.claims c
          JOIN ordering.payments p ON p.id = c.payment_id
          WHERE c.ring_item_id = r.id
            AND c.resolution = 'REFUND' AND c.status = 'CLOSED'
            AND p.payment_type = 'REFUND' AND p.status = 'SUCCEEDED'
        ) THEN 'DISABLED'
        WHEN o.status = 'COMPLETED' THEN 'ACTIVE'
        ELSE 'DRAFT'
      END AS status
    FROM ordering.ring_items r
    JOIN ordering.orders o ON o.id = r.order_id
    LEFT JOIN design.ring_designs d ON d.id =
      CASE WHEN r.design_snapshot->>'design_id' ~ ${UUID}
        THEN (r.design_snapshot->>'design_id')::uuid END
    WHERE o.status <> 'PENDING_DEPOSIT' AND ${filter}
    ORDER BY r.id
    LIMIT ${limit}`;
}
