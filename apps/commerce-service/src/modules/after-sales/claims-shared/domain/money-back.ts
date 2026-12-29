import {
  CLAIM_REASONS,
  CLAIM_REFUND_LIMIT,
  ORDER_REASONS,
} from '@app/contracts';
import { addDays } from '../../../shared/deliveries/delivery-days';
import { Refusal } from '../../../shared/refusal';
import { vietnamDate } from '../../../shared/vietnam-day';
import type { MoneyBack } from './claim-change';
import { isUnderWarranty } from './repair-offers';
import type { StoredClaim } from './stored-claim';

/** What can go back for one ring now. */
export interface RefundMoney {
  /** Its price without what went back for it before, and never more than is left of the order (AFT-07). */
  readonly mostVnd: bigint;
  /** Payments of the order whose account can get it. */
  readonly sourcePaymentIds: readonly string[];
}

type SentClaim = Pick<StoredClaim, 'createdAt'> & {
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
 * ring that cannot be repaired. Both count from the day the claim was sent. Undefined: no money back.
 */
export function returnOf(
  { createdAt, ring }: SentClaim,
  directReturnDays: number,
): 'FREELY' | 'NOT_REPAIRABLE' | undefined {
  const until = directReturnUntil(ring, directReturnDays);
  if (until && vietnamDate(createdAt) <= until) return 'FREELY';
  const { warrantyExpiresAt } = ring;
  const warrantyUntil = warrantyExpiresAt && vietnamDate(warrantyExpiresAt);
  return isUnderWarranty({ warrantyUntil }, createdAt)
    ? 'NOT_REPAIRABLE'
    : undefined;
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
  if (sourcePaymentId && !sourcePaymentIds.includes(sourcePaymentId)) {
    throw new Refusal(ORDER_REASONS.REFUND_SOURCE_INVALID);
  }
}
