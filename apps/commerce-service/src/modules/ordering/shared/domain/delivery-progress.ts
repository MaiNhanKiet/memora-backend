import type { DeliveryState } from '@app/contracts';

/** What the rules of an order ask about its deliveries. */
export interface DeliveryTry {
  readonly status: DeliveryState;
  readonly holdExpiresAt?: Date;
  readonly faultParty?: string;
  readonly returnedAt?: Date;
}

export interface DeliveryProgress {
  /** A day is proposed, held or booked, or the rings are out or delivered. */
  readonly isUnderWay: boolean;
  /** Until when the day that is held can be paid. */
  readonly holdExpiresAt?: Date;
  /** Of deliveries that failed: whether the rings are in the store again. */
  readonly failedParcel?: 'AWAY' | 'BACK';
  /** Those that count against the customer (FUL-09). */
  readonly customerFailures: number;
}

const OFFERED: ReadonlySet<DeliveryState> = new Set(['PROPOSED', 'HOLD']);
const FAILED: ReadonlySet<DeliveryState> = new Set(['FAILED', 'REJECTED']);
const TAKEN: ReadonlySet<DeliveryState> = new Set([
  'BOOKED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
]);

/** Without those that were cancelled. */
export function deliveryProgress(
  deliveries: readonly DeliveryTry[],
): DeliveryProgress {
  const failed = deliveries.filter(({ status }) => FAILED.has(status));
  return {
    isUnderWay: failed.length < deliveries.length,
    holdExpiresAt: deliveries.find(({ status }) => status === 'HOLD')
      ?.holdExpiresAt,
    failedParcel:
      failed.length === 0
        ? undefined
        : failed.every(({ returnedAt }) => returnedAt)
          ? 'BACK'
          : 'AWAY',
    customerFailures: failed.filter(
      ({ faultParty }) => faultParty === 'CUSTOMER',
    ).length,
  };
}

/** The balance was paid for a day, or was before it: the way to receive is fixed (FUL-13). */
export function wasBooked(deliveries: readonly DeliveryTry[]): boolean {
  return deliveries.some(({ status }) => !OFFERED.has(status));
}

/** A delivery brings the rings, or brought them. */
export function isTaken(deliveries: readonly DeliveryTry[]): boolean {
  return deliveries.some(({ status }) => TAKEN.has(status));
}

/** Too many failures by the customer: only the store hands the rings over (FUL-09). */
export function isStoreOnly(
  { customerFailures }: Pick<DeliveryProgress, 'customerFailures'>,
  maxFailures: number,
): boolean {
  return customerFailures >= maxFailures;
}
