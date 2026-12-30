import {
  CLAIM_REASONS,
  CLAIM_REFUND_LIMIT,
  ORDER_REASONS,
} from '@app/contracts';
import { addDays } from '../../../shared/deliveries/delivery-days';
import { Refusal } from '../../../shared/refusal';
import { vietnamDate } from '../../../shared/vietnam-day';
import type { MoneyBack } from './claim-change';
import { isReady } from './claim-steps';
import { isUnderWarranty } from './repair-offers';
import { paidFeeOf, type StoredClaim } from './stored-claim';

/** What can go back for one ring now. */
export interface RefundMoney {
  /** Its price without what went back for it before, and never more than is left of the order (AFT-07). */
  readonly mostVnd: bigint;
  /** Payments of the order whose account can get it. */
  readonly sourcePaymentIds: readonly string[];
}

type SentClaim = Pick<StoredClaim, 'createdAt' | 'status'> & {
  readonly ring: Pick<StoredClaim['ring'], 'completedAt' | 'warrantyExpiresAt'>;
};

/** The last day on which a claim gets money back without another reason (`YYYY-MM-DD`). */
export function directReturnUntil(
  { completedAt }: SentClaim['ring'],
  directReturnDays: number,
): string | undefined {
  return completedAt && addDays(vietnamDate(completedAt), directReturnDays);
}

/**
 * `FREELY`: sent soon enough after the handover. `NOT_REPAIRABLE`: later, but under warranty, so only for a
 * ring that cannot be repaired. Both count from the day the claim was sent. Undefined: only when the store
 * lost the ring or broke it (`lostRingMoney`).
 */
export function returnOf(
  { createdAt, status, ring }: SentClaim,
  directReturnDays: number,
): 'FREELY' | 'NOT_REPAIRABLE' | undefined {
  if (isReady({ status })) return undefined;
  const until = directReturnUntil(ring, directReturnDays);
  if (until && vietnamDate(createdAt) <= until) return 'FREELY';
  const { warrantyExpiresAt } = ring;
  const warrantyUntil = warrantyExpiresAt && vietnamDate(warrantyExpiresAt);
  return isUnderWarranty({ warrantyUntil }, createdAt)
    ? 'NOT_REPAIRABLE'
    : undefined;
}

/**
 * The store lost the ring or broke it: all of its price that is left, and what was paid for its repair.
 * Nobody types this amount.
 */
export function lostRingMoney(
  claim: Pick<StoredClaim, 'history'>,
  { mostVnd }: Pick<RefundMoney, 'mostVnd'>,
): Required<Pick<MoneyBack, 'amountVnd' | 'feeBackVnd'>> {
  const feeBackVnd = paidFeeOf(claim);
  return { amountVnd: mostVnd + feeBackVnd, feeBackVnd };
}

export function requireMoneyBack(
  claim: SentClaim,
  { amountVnd, sourcePaymentId, isNotRepairable }: MoneyBack,
  { mostVnd, sourcePaymentIds }: RefundMoney,
  directReturnDays: number,
): void {
  const way = returnOf(claim, directReturnDays);
  if (!way || (way === 'NOT_REPAIRABLE' && !isNotRepairable)) {
    throw new Refusal(CLAIM_REASONS.RETURN_NOT_POSSIBLE);
  }
  if (amountVnd > mostVnd) {
    throw new Refusal(ORDER_REASONS.REFUND_TOO_MUCH, [
      {
        code: CLAIM_REFUND_LIMIT,
        message: String(mostVnd),
        field: 'amountVnd',
      },
    ]);
  }
  requireSource(sourcePaymentId, sourcePaymentIds);
}

export function requireSource(
  sourcePaymentId: string | undefined,
  known: RefundMoney['sourcePaymentIds'],
): void {
  if (sourcePaymentId && !known.includes(sourcePaymentId)) {
    throw new Refusal(ORDER_REASONS.REFUND_SOURCE_INVALID);
  }
}
