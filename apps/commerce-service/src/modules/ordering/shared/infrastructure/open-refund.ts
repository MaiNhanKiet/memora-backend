import {
  ORDER_REASONS,
  type OrderPaymentStatus,
  type OrderPaymentType,
} from '@app/contracts';
import type { payments, Prisma } from '../../../../../generated/prisma/client';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { refundableOf } from '../domain/refundable';

export interface NewRefund {
  readonly orderId: string;
  /** Of the order, as `lockOrder` gave them. */
  readonly payments: readonly payments[];
  readonly amountVnd: bigint;
  readonly reason: string;
  /** Who wants it: a Manager, or the customer who cancels because of a shortage. */
  readonly actorUserId: string;
  /**
   * Whose bank account gets it. Absent: the last DEPOSIT or BALANCE that was paid. For a SERVICE_FEE the
   * caller says the limit: it is no money of the order.
   */
  readonly sourcePaymentId?: string;
  /**
   * The most a Manager may give back on an order as it is. Absent: a cancel or a change agreed on the
   * amount, and everything that came in can go back.
   */
  readonly limitVnd?: bigint;
  readonly now: Date;
}

/**
 * Writes a refund that waits for a Manager to send it. The order must be locked with `lockOrder`.
 * Gives the id, or the code of ORDER_REASONS that forbids it; nothing is written then.
 */
export async function openRefund(
  tx: Prisma.TransactionClient,
  {
    orderId,
    payments: known,
    amountVnd,
    reason,
    actorUserId,
    sourcePaymentId,
    limitVnd,
    now,
  }: NewRefund,
): Promise<{ readonly refundId: string } | { readonly refused: string }> {
  // UNIQUE payments_one_open_refund_uq says the same.
  const isOpen = known.some(
    ({ payment_type, status }) =>
      payment_type === 'REFUND' && status === 'PENDING',
  );
  if (isOpen) return { refused: ORDER_REASONS.REFUND_OPEN };
  const paid = known
    .filter(
      ({ payment_type, status }) =>
        (payment_type === 'DEPOSIT' || payment_type === 'BALANCE') &&
        status === 'SUCCEEDED',
    )
    .sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  const source = sourcePaymentId
    ? known.find(
        ({ id, payment_type, status }) =>
          id === sourcePaymentId &&
          payment_type !== 'REFUND' &&
          status === 'SUCCEEDED',
      )
    : paid.at(-1);
  if (!source) return { refused: ORDER_REASONS.REFUND_SOURCE_INVALID };
  const mostVnd = limitVnd ?? refundableOf(toStored(known));
  if (amountVnd <= 0n || amountVnd > mostVnd) {
    return { refused: ORDER_REASONS.REFUND_TOO_MUCH };
  }
  const { id: refundId } = await tx.payments.create({
    data: {
      order_id: orderId,
      payment_type: 'REFUND',
      amount_vnd: amountVnd,
      status: 'PENDING',
      reason,
      created_by_user_id: actorUserId,
      source_payment_id: source.id,
      created_at: now,
    },
    select: { id: true },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'ORDER_REFUND_OPENED',
    entityType: 'orders',
    entityId: orderId,
    changes: {
      refund_id: [null, refundId],
      amount_vnd: [null, Number(amountVnd)],
      reason: [null, reason],
      ...(limitVnd !== undefined && { limit_vnd: [null, Number(limitVnd)] }),
    },
  });
  return { refundId };
}

/** The refund a cancel agreed on. When it is paid the order is over, whatever the customer left. */
export async function agreedRefundId(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<string | undefined> {
  const opened = await tx.audit_events.findMany({
    where: {
      entity_type: 'orders',
      entity_id: orderId,
      action: 'ORDER_REFUND_OPENED',
    },
    select: { changes: true },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  for (const { changes } of opened) {
    const { refund_id, limit_vnd } = changes as {
      refund_id: [null, string];
      limit_vnd?: unknown;
    };
    if (limit_vnd === undefined) return refund_id[1];
  }
  return undefined;
}

/** The payments of one order in the form the rules read. */
export function toStored(rows: readonly payments[]) {
  const typeOf = new Map(rows.map((row) => [row.id, row.payment_type]));
  return rows.map((row) => ({
    id: row.id,
    type: row.payment_type as OrderPaymentType,
    status: row.status as OrderPaymentStatus,
    amountVnd: row.amount_vnd,
    refundOf: typeOf.get(row.source_payment_id ?? '') as
      OrderPaymentType | undefined,
  }));
}
