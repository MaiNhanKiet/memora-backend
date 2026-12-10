import type {
  DeliveryTripReconciliation,
  OwnDeliveryRedeliveryFee,
} from '@app/contracts';
import { isRedeliveryAttempt } from '../../shared/delivery-attempts/delivery-attempts';
import { DELIVERY_VERIFICATION_MS } from './delivery-handover.repository';

/**
 * Plan C (mobile shipper app) read rules: pure functions shared by the shipper detail,
 * dashboard and history reads. No Nest, Prisma or gRPC.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** D-R3: the shipper history reaches back at most this many days (Vietnam dates). */
export const SHIPPER_HISTORY_DAYS = 30;
export const SHIPPER_HISTORY_MAX_LIMIT = 50;
/** Trip states in which a shipper still holds packages (D-OPEN) and CLOSE is allowed. */
const OPEN_TRIP_STATUSES: readonly string[] = ['PUBLISHED', 'IN_PROGRESS'];

/** YYYY-MM-DD of `value` in Vietnam time (UTC+7, no daylight saving). */
export function vietnamDate(value: Date): string {
  return new Date(value.getTime() + 7 * 60 * 60_000).toISOString().slice(0, 10);
}

/** D-OPEN: a trip dated before today that the shipper has not finished. */
export function isTripOverdue(
  tripStatus: string,
  tripDate: string,
  today: string,
): boolean {
  return OPEN_TRIP_STATUSES.includes(tripStatus) && tripDate < today;
}

export interface ReconciledStop {
  readonly deliveryStatus: string | undefined;
  readonly hasHandoverRecord: boolean;
  /** A STORE_RETURN_RECEIVE event of this delivery names this trip. */
  readonly returnReceivedOnTrip: boolean;
}

/**
 * D-S7/S8: the CLOSE rule per stop. Delivered = DELIVERED with a handover record; returned =
 * RETURNED_TO_STORE with a Store receipt bound to this trip. Anything else is pending.
 */
export function stopReconciliation(
  stop: ReconciledStop,
): 'DELIVERED' | 'RETURNED' | 'PENDING' {
  if (stop.deliveryStatus === 'DELIVERED' && stop.hasHandoverRecord)
    return 'DELIVERED';
  if (stop.deliveryStatus === 'RETURNED_TO_STORE' && stop.returnReceivedOnTrip)
    return 'RETURNED';
  return 'PENDING';
}

/** D-S7/S8: counts over the trip's current stops (removed stops are not passed in). */
export function tripReconciliation(
  tripStatus: string,
  stops: readonly ReconciledStop[],
): DeliveryTripReconciliation {
  let deliveredCount = 0;
  let returnedReceivedCount = 0;
  for (const stop of stops) {
    const state = stopReconciliation(stop);
    if (state === 'DELIVERED') deliveredCount += 1;
    else if (state === 'RETURNED') returnedReceivedCount += 1;
  }
  const pendingCount = stops.length - deliveredCount - returnedReceivedCount;
  return {
    deliveredCount,
    returnedReceivedCount,
    pendingCount,
    closeReady:
      OPEN_TRIP_STATUSES.includes(tripStatus) &&
      stops.length > 0 &&
      pendingCount === 0,
  };
}

/**
 * D-S6: redelivery fee state of an attempt. Undefined on a first attempt (no fee applies). A
 * redelivery with a zero fee is FREE; otherwise PAID once its booking's payment gate
 * (DELIVERY_PAYMENT_CUTOFF) settled as PAID_IN_TIME, else UNPAID.
 */
export function redeliveryFeeState(input: {
  readonly attemptNo: number;
  readonly amountDue: number;
  readonly paidInTime: boolean;
}): OwnDeliveryRedeliveryFee | undefined {
  if (!isRedeliveryAttempt(input.attemptNo)) return undefined;
  if (input.amountDue <= 0) return 'FREE';
  return input.paidInTime ? 'PAID' : 'UNPAID';
}

/** D-QR: end of the 15-minute window after the QR scan. */
export function verificationExpiresAt(verifiedAt: Date): Date {
  return new Date(verifiedAt.getTime() + DELIVERY_VERIFICATION_MS);
}

/**
 * D-QR, display only: the checks COMPLETE_DELIVERY makes on the QR session and the trip. The
 * completion keeps its own guard; this only tells the app whether to offer it.
 */
export function canCompleteDelivery(input: {
  readonly sessionStatus: string;
  readonly verifiedAt: Date | undefined;
  readonly verifiedVia: string | undefined;
  readonly verifiedByShipper: boolean;
  readonly deliveryStatus: string;
  readonly tripStatus: string | undefined;
  readonly hasHandoverRecord: boolean;
  readonly redeliveryFee: OwnDeliveryRedeliveryFee | undefined;
  readonly now: Date;
}): boolean {
  return (
    input.sessionStatus === 'VERIFIED' &&
    input.verifiedVia === 'QR' &&
    input.verifiedByShipper &&
    input.verifiedAt !== undefined &&
    verificationExpiresAt(input.verifiedAt) > input.now &&
    input.deliveryStatus === 'OUT_FOR_DELIVERY' &&
    input.tripStatus === 'IN_PROGRESS' &&
    !input.hasHandoverRecord &&
    input.redeliveryFee !== 'UNPAID'
  );
}

/**
 * D-R3: the history date range (Vietnam dates, inclusive). Defaults: from = today - 30 days,
 * to = today. Undefined when a date is malformed, from > to, from is earlier than today - 30
 * days or to is later than today.
 */
export function shipperHistoryRange(
  from: string | undefined,
  to: string | undefined,
  now: Date,
): { from: string; to: string } | undefined {
  const today = vietnamDate(now);
  const earliest = new Date(Date.parse(today) - SHIPPER_HISTORY_DAYS * DAY_MS)
    .toISOString()
    .slice(0, 10);
  const range = { from: from ?? earliest, to: to ?? today };
  const valid = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  if (
    !valid(range.from) ||
    !valid(range.to) ||
    range.from > range.to ||
    range.from < earliest ||
    range.to > today
  )
    return undefined;
  return range;
}
