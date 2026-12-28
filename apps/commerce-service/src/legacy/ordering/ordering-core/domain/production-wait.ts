import type { OrderProductionWait } from '@app/contracts';

/** Internal reasons that only the store can clear (R54 retry, certified reservation, P1 review). */
const STORE_ACTION_REASONS: readonly string[] = [
  'PRODUCTION_LOCK_RETRY_EXHAUSTED',
  'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED',
  'P1_PAID_LATE',
  'P1_RECONCILIATION_REQUIRED',
];

/**
 * Customer view of a paid order that has no Production Lock yet (C-08). `paidForLock` is true when
 * the payment that triggers the lock is fully credited: All-NONE P1 in AWAITING_P1, or FP/SW P2 in
 * AWAITING_P2. The internal payment_attention_reason is reduced to a customer-safe code: no stock
 * details and nothing that grants the staff retry (R54).
 */
export function resolveProductionWait(params: {
  readonly paidForLock: boolean;
  readonly attentionReason?: string;
  readonly actionScheduled: boolean;
  /** orders.payment_action_retry_count: above 0 after a failed lock attempt. */
  readonly retryCount: number;
}): OrderProductionWait | undefined {
  if (!params.paidForLock) return undefined;
  const reason = params.attentionReason;
  if (reason && STORE_ACTION_REASONS.includes(reason)) {
    return { state: 'NEEDS_STORE_ACTION', reasonCode: 'STORE_REVIEW' };
  }
  if (reason === 'STOCK_UNAVAILABLE') {
    // The 7-day stock window keeps a run scheduled; once it ends the store has to act.
    return params.actionScheduled
      ? { state: 'RETRYING', reasonCode: 'AWAITING_MATERIALS' }
      : { state: 'NEEDS_STORE_ACTION', reasonCode: 'STORE_REVIEW' };
  }
  if (reason) {
    // An unknown internal reason is not shown; the store reviews it.
    return { state: 'NEEDS_STORE_ACTION', reasonCode: 'STORE_REVIEW' };
  }
  if (params.actionScheduled && params.retryCount > 0) {
    return { state: 'RETRYING', reasonCode: 'SYSTEM_RETRY' };
  }
  return { state: 'WAITING_LOCK', reasonCode: 'PRODUCTION_SCHEDULING' };
}
