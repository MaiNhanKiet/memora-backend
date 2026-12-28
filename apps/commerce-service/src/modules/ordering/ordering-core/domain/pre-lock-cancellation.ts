/**
 * C2 (Leader decision 09/12/2026): an order with a FINGERPRINT or SOUNDWAVE ring (mixed NONE +
 * FP/SW included) whose P1 has SUCCEEDED and that has no Production Lock may be cancelled as a
 * whole on the customer's request, approved by one Manager. A refused or revoked consent after P1
 * goes through the same request. Without a successful P1 the customer cancels directly
 * (`POST /orders/{orderId}/cancel`); after the lock an FP/SW order cannot be cancelled.
 */

/** `requested_snapshot.kind` of a pre-lock request. Post-lock requests have no kind. */
export const PRE_LOCK_CANCELLATION = 'PRE_LOCK';

/** Order statuses after P1 and before the Production Lock. */
export const PRE_LOCK_CANCELLABLE_STATUSES: readonly string[] = [
  'AWAITING_P1',
  'DESIGN_IN_PROGRESS',
  'PENDING_FINAL_QUOTE',
  'AWAITING_FINAL_CONFIRMATION',
  'AWAITING_P2',
];

/** Order statuses that hold a Production Lock. */
export const PRODUCTION_LOCKED_STATUSES: readonly string[] = [
  'PRODUCTION_AUTHORIZED',
  'IN_PRODUCTION',
  'READY_FOR_HANDOVER',
  'COMPLETED',
];

export const CANCELLATION_P1_NOT_PAID =
  'CANCELLATION_P1_NOT_PAID: P1 has not been paid; cancel the order directly with POST /api/v1/orders/{orderId}/cancel';
export const CANCELLATION_PRODUCTION_LOCKED =
  'CANCELLATION_PRODUCTION_LOCKED: an order with fingerprint or soundwave rings cannot be cancelled after the Production Lock';
export const CANCELLATION_COST_EXCEEDS_COLLECTED =
  'CANCELLATION_COST_EXCEEDS_COLLECTED: the approved cost is above the amount collected for the order';

export function cancellationNotAllowed(orderStatus: string): string {
  return `CANCELLATION_NOT_ALLOWED: an order in ${orderStatus} cannot be cancelled`;
}

/** True when the order has at least one FINGERPRINT or SOUNDWAVE ring. */
export function hasPersonalizedRing(
  packages: readonly (string | undefined)[],
): boolean {
  return packages.some((pkg) => pkg === 'FINGERPRINT' || pkg === 'SOUNDWAVE');
}

/** Conflict message for a pre-lock request or approval at `orderStatus`, or undefined when allowed. */
export function preLockStatusConflict(orderStatus: string): string | undefined {
  if (PRE_LOCK_CANCELLABLE_STATUSES.includes(orderStatus)) return undefined;
  return PRODUCTION_LOCKED_STATUSES.includes(orderStatus)
    ? CANCELLATION_PRODUCTION_LOCKED
    : cancellationNotAllowed(orderStatus);
}

/**
 * Conflict message when finishing an approved pre-lock cancellation. Operations has already
 * stopped the order and blocks any new lock, so only a locked or already cancelled order is
 * refused; a status moved by the P1 payment action meanwhile (for example EXPIRED_UNPAID) is not.
 */
export function preLockFinishConflict(orderStatus: string): string | undefined {
  if (PRODUCTION_LOCKED_STATUSES.includes(orderStatus))
    return CANCELLATION_PRODUCTION_LOCKED;
  return orderStatus === 'CANCELLED'
    ? cancellationNotAllowed(orderStatus)
    : undefined;
}

/**
 * Pricing rules (Kiệt, 2026-12-11): the CANCELLATION_FEE stage of a request at decision time.
 * A pre-lock request is BEFORE_PRODUCTION_LOCK; after the lock, a finished order waiting for
 * handover (also an unclaimed one) is READY_FOR_HANDOVER, anything else IN_PRODUCTION.
 */
export function cancellationStageOf(
  preLock: boolean,
  orderStatus: string,
): 'BEFORE_PRODUCTION_LOCK' | 'IN_PRODUCTION' | 'READY_FOR_HANDOVER' {
  if (preLock) return 'BEFORE_PRODUCTION_LOCK';
  return orderStatus === 'READY_FOR_HANDOVER'
    ? 'READY_FOR_HANDOVER'
    : 'IN_PRODUCTION';
}

export const CANCELLATION_STAGE_CHANGED = 'CANCELLATION_STAGE_CHANGED';
export const MEMORA_FAULT_COST_NOT_ZERO = 'MEMORA_FAULT_COST_NOT_ZERO';
