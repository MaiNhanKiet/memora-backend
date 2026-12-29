import { Prisma } from '../../../../generated/prisma/client';
import type { V3Client } from '../v3-client';

/**
 * Condition on a claim `x`: its ring is made again. The exchange is agreed, the old ring is written off, and
 * the new one waits for its parts or is with a Jeweler. Everything that looks for rings to make takes these
 * besides those of paid orders, although their order is COMPLETED.
 */
const IS_EXCHANGE_IN_WORK = Prisma.sql`(
  x.resolution = 'EXCHANGE' AND x.accepted_at IS NOT NULL
  AND (x.status = 'IN_PROCESS'
    OR (x.status = 'UNDER_REVIEW' AND x.due_at IS NULL)))`;

/**
 * Joins a ring `r` of an order `o` with `made`, one row when the shop has to make it: the deposit of its
 * order is paid, or it is made again for an agreed exchange. `made.since` is its age in every waiting list.
 * An exchange is as old as the day it was agreed, not as its order: it never goes before an order that was
 * paid earlier than that. `made.claim_id` and `made.claim_code` are null for a ring of a paid order.
 */
export const RINGS_TO_MAKE = Prisma.sql`
  JOIN LATERAL (
    SELECT p.paid_at AS since, NULL::uuid AS claim_id, NULL::text AS claim_code
    FROM ordering.payments p
    WHERE o.status = 'PROCESSING' AND p.order_id = o.id
      AND p.payment_type = 'DEPOSIT' AND p.status = 'SUCCEEDED'
    UNION ALL
    SELECT x.accepted_at, x.id, x.claim_code FROM after_sales.claims x
    WHERE o.status = 'COMPLETED' AND x.ring_item_id = r.id
      AND ${IS_EXCHANGE_IN_WORK}
  ) made ON TRUE`;

export interface ExchangeInWork {
  readonly claimId: string;
  readonly claimCode: string;
  /** False: it still waits for something. */
  readonly isStarted: boolean;
}

/** Those of these rings that are made again now, by ring id. */
export async function exchangesInWork(
  client: V3Client,
  ringItemIds: readonly string[],
): Promise<Map<string, ExchangeInWork>> {
  if (ringItemIds.length === 0) return new Map();
  const rows = await client.$queryRaw<
    {
      id: string;
      claim_code: string;
      ring_item_id: string;
      is_started: boolean;
    }[]
  >`
    SELECT x.id, x.claim_code, x.ring_item_id, x.status = 'IN_PROCESS' AS is_started
    FROM after_sales.claims x
    WHERE x.ring_item_id = ANY(${[...ringItemIds]}::uuid[])
      AND ${IS_EXCHANGE_IN_WORK}`;
  return new Map(
    rows.map((row) => [
      row.ring_item_id,
      {
        claimId: row.id,
        claimCode: row.claim_code,
        isStarted: row.is_started,
      },
    ]),
  );
}

/** A work order WARRANTY can be for a repair or for a ring that is made again. */
export async function isExchangeWork(
  client: V3Client,
  workOrderId: string,
): Promise<boolean> {
  const claims = await client.claims.count({
    where: { work_order_id: workOrderId, resolution: 'EXCHANGE' },
  });
  return claims > 0;
}
