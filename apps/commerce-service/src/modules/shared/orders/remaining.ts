import type {
  orders,
  payments,
  Prisma,
} from '../../../../generated/prisma/client';

const OF_ORDER: ReadonlySet<string | undefined> = new Set([
  'DEPOSIT',
  'BALANCE',
]);

/** The rings and the fees, as they are now. */
export async function totalOf(
  tx: Prisma.TransactionClient,
  order: orders,
): Promise<bigint> {
  const { _sum } = await tx.ring_items.aggregate({
    where: { order_id: order.id },
    _sum: { price_vnd: true },
  });
  return (_sum.price_vnd ?? 0n) + order.delivery_fee_vnd + order.extra_fee_vnd;
}

/**
 * What is still to pay (section 4 of the Ordering document); below 0 when too much was paid. `order` and
 * `payments` are what `lockOrder` gave. Fees of a claim are not part of it.
 */
export async function remainingOf(
  tx: Prisma.TransactionClient,
  { order, payments }: { order: orders; payments: readonly payments[] },
): Promise<bigint> {
  const typeOf = new Map(payments.map((row) => [row.id, row.payment_type]));
  const paidVnd = payments.reduce((sum, row) => {
    if (row.status !== 'SUCCEEDED') return sum;
    if (OF_ORDER.has(row.payment_type)) return sum + row.amount_vnd;
    const isRefundOfOrder =
      row.source_payment_id !== null &&
      OF_ORDER.has(typeOf.get(row.source_payment_id));
    return isRefundOfOrder ? sum - row.amount_vnd : sum;
  }, 0n);
  return (await totalOf(tx, order)) - paidVnd;
}
