import type {
  claims,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';

type FeeOfClaim = Pick<claims, 'claim_code' | 'payment_id'>;

/**
 * A fee has no column for its claim: the code of the claim is its `reason`, because a claim points only to
 * the one payment that counts. A row without a reason is known by that.
 */
export function claimOfFee<T extends FeeOfClaim>(
  known: readonly T[],
  { id, payment_type, reason }: payments,
): T | undefined {
  if (payment_type !== 'SERVICE_FEE') return undefined;
  return known.find(
    ({ claim_code, payment_id }) => claim_code === reason || payment_id === id,
  );
}

/**
 * What came with a fee and nobody asked for: it was paid twice, or it is another amount. Less what goes back
 * already. `known`: all payments of the order. `paidFees`: of `readPaidFees`.
 */
export function extraOfFee(
  fee: payments,
  claim: Pick<claims, 'payment_id' | 'amount_vnd'> | undefined,
  known: readonly payments[],
  paidFees: ReadonlyMap<string, bigint>,
): bigint {
  if (fee.payment_type !== 'SERVICE_FEE' || fee.status !== 'SUCCEEDED') {
    return 0n;
  }
  const askedVnd =
    paidFees.get(fee.id) ??
    (claim?.payment_id === fee.id ? claim.amount_vnd : 0n);
  const backVnd = known
    .filter(
      ({ source_payment_id, status }) =>
        source_payment_id === fee.id &&
        (status === 'SUCCEEDED' || status === 'PENDING'),
    )
    .reduce((sum, { amount_vnd }) => sum + amount_vnd, 0n);
  const extraVnd = fee.amount_vnd - askedVnd - backVnd;
  return extraVnd > 0n ? extraVnd : 0n;
}

/** Undefined for every other payment. */
export async function readClaimOfFee(
  tx: Prisma.TransactionClient,
  payment: payments,
): Promise<claims | undefined> {
  if (payment.payment_type !== 'SERVICE_FEE') return undefined;
  const known = await tx.claims.findMany({
    where: {
      OR: [
        { payment_id: payment.id },
        ...(payment.reason ? [{ claim_code: payment.reason }] : []),
      ],
    },
  });
  return claimOfFee(known, payment);
}
