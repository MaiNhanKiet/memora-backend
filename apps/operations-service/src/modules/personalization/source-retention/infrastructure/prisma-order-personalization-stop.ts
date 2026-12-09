import type { Prisma } from '../../../../../generated/prisma/client';
import {
  ORDER_CANCELLED_BEFORE_LOCK,
  orderSourcePurgeDueAt,
} from '../domain/order-source-retention';

export interface OrderPersonalizationStop {
  readonly orderId: string;
  readonly cancellationRequestId: string;
  readonly now: Date;
}

/**
 * C2, inside the Operations pre-lock cancellation stop (same transaction, under the order's
 * production-lock advisory lock): stops the order's personalization work and schedules the purge
 * of its source data `ORDER_SOURCE_RETENTION_DAYS` later. Open capture sessions are cancelled and
 * submitted design change requests rejected. Consents are kept as audit (a refused or revoked
 * consent does not block this). New captures, uploads and consents are refused afterwards because
 * Commerce reports `p1Paid = false` for an order with an approved cancellation. Idempotent: a
 * repeat keeps the first schedule. Returns when the purge is due.
 */
export async function stopOrderPersonalizationForCancellation(
  tx: Prisma.TransactionClient,
  { orderId, cancellationRequestId, now }: OrderPersonalizationStop,
): Promise<Date> {
  await tx.$executeRaw`
    UPDATE personalization.capture_sessions
    SET status = 'CANCELLED',
        failure_reason = 'ORDER_CANCELLED',
        ended_at = GREATEST(now(), COALESCE(started_at, created_at))
    WHERE order_id = ${orderId}::uuid AND status IN ('CREATED', 'IN_PROGRESS')
  `;
  await tx.change_requests.updateMany({
    where: { order_id: orderId, status: 'SUBMITTED' },
    data: {
      status: 'REJECTED',
      reviewed_at: now,
      decision_note: 'ORDER_CANCELLED',
    },
  });
  await tx.order_source_purges.createMany({
    data: [
      {
        order_id: orderId,
        cancellation_request_id: cancellationRequestId,
        reason: ORDER_CANCELLED_BEFORE_LOCK,
        scheduled_at: now,
        due_at: orderSourcePurgeDueAt(now),
      },
    ],
    skipDuplicates: true,
  });
  const purge = await tx.order_source_purges.findUniqueOrThrow({
    where: { order_id: orderId },
    select: { due_at: true },
  });
  return purge.due_at;
}
