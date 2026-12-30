import { CLAIM_ACTION, CLAIM_ENTITY } from '../claims/claim-log';
import type { V3Client } from '../v3-client';

/** `changes` of CLAIM_FEE_PAID, besides what came in. */
export interface PaidFeeFacts {
  readonly payment_id: string;
  /** What was asked for. */
  readonly fee_vnd: number;
}

/**
 * What each fee of a repair was paid for, by id of its payment. The amount of a claim changes when the store
 * loses the ring after that, so only the audit log knows it.
 */
export async function readPaidFees(
  client: V3Client,
  claimIds: readonly string[],
): Promise<Map<string, bigint>> {
  if (claimIds.length === 0) return new Map();
  const rows = await client.audit_events.findMany({
    where: {
      entity_type: CLAIM_ENTITY,
      entity_id: { in: [...claimIds] },
      action: CLAIM_ACTION.FEE_PAID,
    },
    select: { changes: true },
  });
  return new Map(
    rows.flatMap(({ changes }) => {
      const { payment_id, fee_vnd } = changes as Partial<PaidFeeFacts>;
      return payment_id && fee_vnd !== undefined
        ? [[payment_id, BigInt(fee_vnd)] as const]
        : [];
    }),
  );
}

interface RefundFacts {
  readonly refund_id: readonly [null, string];
  readonly fee_vnd?: readonly [null, number];
}

/**
 * The fee of a repair in the refunds of an order, by id of the refund: what came back for a ring the store
 * lost is more than its price. It is no money of the order, and `openRefund` writes it into the audit log.
 */
export async function readFeesBack(
  client: V3Client,
  orderId: string,
): Promise<Map<string, bigint>> {
  const rows = await client.audit_events.findMany({
    where: {
      entity_type: 'orders',
      entity_id: orderId,
      action: 'ORDER_REFUND_OPENED',
    },
    select: { changes: true },
  });
  return new Map(
    rows.flatMap(({ changes }) => {
      const { refund_id, fee_vnd } = changes as unknown as RefundFacts;
      return fee_vnd ? [[refund_id[1], BigInt(fee_vnd[1])] as const] : [];
    }),
  );
}
