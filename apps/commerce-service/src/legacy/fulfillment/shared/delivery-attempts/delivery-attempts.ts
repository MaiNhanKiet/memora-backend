import { MAX_DELIVERY_DECLINES } from '@app/contracts';

/**
 * B10 (Leader decision 2026-12-09): which failed home-delivery attempts count toward the limit,
 * shared by the delivery, handover and appointment code of fulfillment. Pure rules: no Nest,
 * Prisma or gRPC.
 *
 * `attempt_no` is the sequence number of a delivery attempt (1 = first delivery, 2 and later =
 * redeliveries the Manager opened). The limit is on COUNTED failed attempts: after
 * MAX_COUNTED_FAILED_ATTEMPTS the order goes to Store pickup. A MEMORA-fault failure stops
 * counting only when the Manager confirms it while opening the redelivery.
 */
export const MAX_COUNTED_FAILED_ATTEMPTS = 2;

/** Attempt number of the first delivery of an order; a higher number is a redelivery. */
export const FIRST_DELIVERY_ATTEMPT_NO = 1;

/** Failure reasons that are MEMORA's fault. QR_NOT_VERIFIED and every other reason always count. */
export const MEMORA_FAULT_FAILURE_REASONS: readonly string[] = [
  'SYSTEM_UNAVAILABLE',
  'PACKAGE_DAMAGED',
];

/** Stable 400 codes of the redelivery decision. They travel as the exception message. */
export const MemoraFaultError = {
  /** A MEMORA-fault reason needs confirmMemoraFault (true or false). */
  MEMORA_FAULT_CONFIRMATION_REQUIRED: 'MEMORA_FAULT_CONFIRMATION_REQUIRED',
  /** confirmMemoraFault true and customerAtFault true together. */
  MEMORA_FAULT_CUSTOMER_CONFLICT: 'MEMORA_FAULT_CUSTOMER_CONFLICT',
  /** confirmMemoraFault sent for a reason that is not a MEMORA fault. */
  MEMORA_FAULT_NOT_APPLICABLE: 'MEMORA_FAULT_NOT_APPLICABLE',
} as const;

export type MemoraFaultErrorCode =
  (typeof MemoraFaultError)[keyof typeof MemoraFaultError];

export function isMemoraFaultReason(reason: string | undefined): boolean {
  return reason !== undefined && MEMORA_FAULT_FAILURE_REASONS.includes(reason);
}

/**
 * The DELIVERY appointment booked for this attempt: a redelivery booking names its delivery
 * (`redeliveryId`), a first-attempt booking names none.
 */
export function bookingBelongsTo(
  snapshot: unknown,
  delivery: { readonly id: string; readonly attemptNo: number },
): boolean {
  const redeliveryId =
    snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
      ? (snapshot as Record<string, unknown>).redeliveryId
      : undefined;
  return isRedeliveryAttempt(delivery.attemptNo)
    ? redeliveryId === delivery.id
    : typeof redeliveryId !== 'string';
}

export function isRedeliveryAttempt(attemptNo: number): boolean {
  return attemptNo > FIRST_DELIVERY_ATTEMPT_NO;
}

export interface FailedAttempt {
  readonly deliveryId: string;
  readonly failureReason: string | undefined;
  /** False only after the Manager confirmed a MEMORA fault. */
  readonly attemptCounted: boolean;
  /** The Manager confirmed or rejected the MEMORA-fault reason. */
  readonly faultReviewed: boolean;
}

/** A MEMORA-fault failure the Manager has not reviewed yet: it does not count until then. */
export function awaitsFaultReview(attempt: FailedAttempt): boolean {
  return isMemoraFaultReason(attempt.failureReason) && !attempt.faultReviewed;
}

/**
 * Failed attempts that count toward the limit. Only the order's newest attempt
 * (`latestDeliveryId`) can still await the Manager's review: an older failure was decided
 * when its redelivery was opened (before B10 every failure counted, which attempt_counted
 * true keeps).
 */
export function countCountedFailures(
  attempts: readonly FailedAttempt[],
  latestDeliveryId: string | undefined,
): number {
  return attempts.filter(
    (attempt) =>
      attempt.attemptCounted &&
      !(attempt.deliveryId === latestDeliveryId && awaitsFaultReview(attempt)),
  ).length;
}

export function reachesFailedAttemptLimit(countedFailures: number): boolean {
  return countedFailures >= MAX_COUNTED_FAILED_ATTEMPTS;
}

/**
 * 04b (decision 10/12/2026): a NOT_AVAILABLE answer to the D-1 window, accepted before the
 * deadline, removes the booking from its DRAFT trip without a fee and is not a failed attempt.
 * After MAX_DELIVERY_DECLINES such declines home delivery is closed and the order goes to Store
 * pickup, as after the B10 failed-attempt limit.
 */
export function reachesDeclineLimit(declines: number): boolean {
  return declines >= MAX_DELIVERY_DECLINES;
}

/** Declines the order may still make once it has made `declines`. */
export function declinesRemaining(declines: number): number {
  return Math.max(0, MAX_DELIVERY_DECLINES - declines);
}

export type RedeliveryFaultDecision =
  | { readonly ok: false; readonly error: MemoraFaultErrorCode }
  | {
      readonly ok: true;
      /** Whether the failed attempt counts toward the limit. */
      readonly attemptCounted: boolean;
      /** The Manager reviewed a MEMORA-fault reason (record who and when). */
      readonly faultReviewed: boolean;
      /** Whether the redelivery fee applies (otherwise the redelivery is free). */
      readonly feeApplies: boolean;
    };

/**
 * The Manager's decision on a failed attempt while opening its redelivery.
 * - MEMORA-fault reason: confirmMemoraFault is required. true: the attempt does not count and the
 *   redelivery is free (customerAtFault true is a conflict). false (the shipper's reason is
 *   rejected): the attempt counts and the fee follows customerAtFault.
 * - Any other reason: confirmMemoraFault must be absent; the attempt counts and the fee follows
 *   customerAtFault, as before B10.
 */
export function decideRedeliveryFault(input: {
  readonly failureReason: string | undefined;
  readonly confirmMemoraFault: boolean | undefined;
  readonly customerAtFault: boolean;
}): RedeliveryFaultDecision {
  if (!isMemoraFaultReason(input.failureReason)) {
    return input.confirmMemoraFault === undefined
      ? {
          ok: true,
          attemptCounted: true,
          faultReviewed: false,
          feeApplies: input.customerAtFault,
        }
      : { ok: false, error: MemoraFaultError.MEMORA_FAULT_NOT_APPLICABLE };
  }
  if (input.confirmMemoraFault === undefined)
    return {
      ok: false,
      error: MemoraFaultError.MEMORA_FAULT_CONFIRMATION_REQUIRED,
    };
  if (input.confirmMemoraFault) {
    return input.customerAtFault
      ? { ok: false, error: MemoraFaultError.MEMORA_FAULT_CUSTOMER_CONFLICT }
      : {
          ok: true,
          attemptCounted: false,
          faultReviewed: true,
          feeApplies: false,
        };
  }
  return {
    ok: true,
    attemptCounted: true,
    faultReviewed: true,
    feeApplies: input.customerAtFault,
  };
}
