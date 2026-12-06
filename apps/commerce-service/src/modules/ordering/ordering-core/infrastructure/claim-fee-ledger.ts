import { randomUUID } from 'node:crypto';
import { Prisma } from '../../../../../generated/prisma/client';

export async function readClaimFeeLedger(
  tx: Prisma.TransactionClient,
  claimId: string,
) {
  const entries = await tx.payment_transactions.findMany({
    where: {
      claim_id: claimId,
      payment_stage: 'SERVICE_FEE',
      status: { in: ['PENDING', 'SUCCEEDED'] },
    },
    orderBy: [{ requested_at: 'asc' }, { id: 'asc' }],
  });
  const paid = entries.filter(
    (row) =>
      row.status === 'SUCCEEDED' &&
      row.transaction_type === 'PAYMENT' &&
      row.provider === 'PAYOS' &&
      row.currency === 'VND',
  );
  const refunds = entries.filter((row) => row.transaction_type === 'REFUND');
  const pending = entries.filter(
    (row) => row.status === 'PENDING' && row.transaction_type === 'PAYMENT',
  );
  const credit = paid.reduce(
    (sum, value) => sum.plus(value.amount),
    new Prisma.Decimal(0),
  );
  const reserved = refunds.reduce(
    (sum, value) => sum.plus(value.amount),
    new Prisma.Decimal(0),
  );
  return { paid, refunds, pending, netCredit: credit.minus(reserved) };
}

/** Caller holds the same claim ledger lock used when allocating PayOS links. */
export async function reserveServiceFeeRefund(
  tx: Prisma.TransactionClient,
  claimId: string,
  quoteId: string,
  allowance: Prisma.Decimal,
) {
  const ledger = await readClaimFeeLedger(tx, claimId);
  let excess = ledger.netCredit.minus(allowance);
  for (const payment of ledger.paid) {
    if (!excess.gt(0)) break;
    const used = ledger.refunds
      .filter((refund) => refund.related_transaction_id === payment.id)
      .reduce((sum, refund) => sum.plus(refund.amount), new Prisma.Decimal(0));
    const amount = Prisma.Decimal.min(excess, payment.amount.minus(used));
    if (!amount.gt(0)) continue;
    await tx.payment_transactions.create({
      data: {
        id: randomUUID(),
        claim_id: claimId,
        quote_id: quoteId,
        related_transaction_id: payment.id,
        payment_stage: 'SERVICE_FEE',
        transaction_type: 'REFUND',
        payment_method: 'PAYOS',
        provider: 'PAYOS',
        amount,
        currency: 'VND',
        status: 'PENDING',
        metadata_json: { reason: 'SERVICE_QUOTE_ADJUSTMENT' },
      },
    });
    excess = excess.minus(amount);
  }
}
