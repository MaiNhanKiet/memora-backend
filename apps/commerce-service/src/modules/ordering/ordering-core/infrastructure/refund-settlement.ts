import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { UNRESOLVED_PAYOUT_STATUSES } from '../domain/refund-payout-status';

/**
 * Locking and the final state of a claim or order cancellation refund, shared by the manual
 * settlement (Store staff evidence + Manager confirmation) and the C3 PayOS payout.
 */

export function jsonObject(value: Prisma.JsonValue | undefined | null) {
  return value && !Array.isArray(value) && typeof value === 'object'
    ? value
    : undefined;
}

function jsonText(value: Prisma.JsonValue | undefined) {
  return typeof value === 'string' ? value : undefined;
}

export function refundCancellationId(row: {
  claim_id: string | null;
  order_id: string | null;
  metadata_json: Prisma.JsonValue;
}) {
  return row.order_id && !row.claim_id
    ? jsonText(jsonObject(row.metadata_json)?.orderCancellationRequestId)
    : undefined;
}

export async function cancellationForRefund(
  tx: Prisma.TransactionClient,
  row: { order_id: string | null; amount: Prisma.Decimal; status: string },
  cancellationId: string,
) {
  if (!row.order_id)
    throw new NotFoundException('Cancellation refund not found');
  const cancellation = await tx.order_cancellation_requests.findFirst({
    where: { id: cancellationId, order_id: row.order_id },
  });
  if (!cancellation)
    throw new NotFoundException('Cancellation refund not found');
  if (
    !cancellation.refund_amount?.eq(row.amount) ||
    cancellation.status !==
      (row.status === 'SUCCEEDED' ? 'CANCELLED' : 'REFUND_PENDING')
  )
    throw new ConflictException(
      'Cancellation no longer matches the approved refund',
    );
  return cancellation;
}

/** Lock order (cancellation refunds) then the refund row; same order everywhere. */
export async function lockRefund(tx: Prisma.TransactionClient, id: string) {
  const source = await tx.payment_transactions.findUnique({ where: { id } });
  if (source?.transaction_type !== 'REFUND')
    throw new NotFoundException('Refund not found');
  const cancellationId = refundCancellationId(source);
  if (cancellationId && source.order_id) {
    await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${source.order_id}::uuid FOR UPDATE`;
  }
  await tx.$queryRaw`SELECT id FROM ordering.payment_transactions WHERE id = ${id}::uuid FOR UPDATE`;
  const row = await tx.payment_transactions.findUniqueOrThrow({
    where: { id },
  });
  if (
    row.transaction_type !== 'REFUND' ||
    (!row.claim_id && !cancellationId) ||
    refundCancellationId(row) !== cancellationId ||
    source.order_id !== row.order_id
  )
    throw new NotFoundException('Refund not found');
  const cancellation = cancellationId
    ? await cancellationForRefund(tx, row, cancellationId)
    : undefined;
  return { row, cancellation };
}

/**
 * The refund is settled: SUCCEEDED with the settlement record, and a cancellation refund also
 * cancels the request and the order. Same final state for `confirm-settlement` and a succeeded
 * PayOS payout.
 */
export async function settleRefund(
  tx: Prisma.TransactionClient,
  locked: Awaited<ReturnType<typeof lockRefund>>,
  settlement: Prisma.InputJsonObject,
  now: Date,
) {
  const { row, cancellation } = locked;
  const metadata = jsonObject(row.metadata_json) ?? {};
  const updated = await tx.payment_transactions.update({
    where: { id: row.id },
    data: {
      status: 'SUCCEEDED',
      completed_at: now,
      metadata_json: { ...metadata, settlement },
    },
  });
  if (cancellation) {
    await tx.order_cancellation_requests.update({
      where: { id: cancellation.id },
      data: { status: 'CANCELLED' },
    });
    await tx.orders.update({
      where: { id: cancellation.order_id },
      data: {
        status: 'CANCELLED',
        cancelled_at: now,
        cancellation_reason: cancellation.decision_reason,
      },
    });
  }
  return updated;
}

/** Status of a payout of the refund that is in flight or succeeded (blocks the manual path). */
export async function findAutomaticPayoutStatus(
  tx: Prisma.TransactionClient,
  refundTransactionId: string,
): Promise<string | undefined> {
  const payout = await tx.refund_payouts.findFirst({
    where: {
      refund_transaction_id: refundTransactionId,
      status: { in: [...UNRESOLVED_PAYOUT_STATUSES, 'SUCCEEDED'] },
    },
    select: { status: true },
  });
  return payout?.status;
}
