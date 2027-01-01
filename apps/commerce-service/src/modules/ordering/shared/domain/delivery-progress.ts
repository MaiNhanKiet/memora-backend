import type { DeliveryState, FaultParty } from '@app/contracts';

/** What the rules of an order ask about its deliveries. */
export interface DeliveryTry {
  readonly status: DeliveryState;
  readonly holdExpiresAt?: Date;
  readonly faultParty?: string;
  /** When a Manager settled the parcel. */
  readonly returnedAt?: Date;
}

export interface DeliveryProgress {
  /** A day is held or booked, or the rings are out or delivered. */
  readonly isUnderWay: boolean;
  /** The store offers a day that the customer has not answered. */
  readonly hasProposal: boolean;
  /** Until when the day that is held can be paid. */
  readonly holdExpiresAt?: Date;
  /** Of deliveries that failed: whether the store has the rings again, or knows that they are lost. */
  readonly failedParcel?: 'AWAY' | 'BACK';
  /** Those that count against the customer (FUL-09). */
  readonly customerFailures: number;
}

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
  const isProposed = ({ status }: DeliveryTry) => status === 'PROPOSED';
  return {
    isUnderWay: deliveries.some(
      (item) => !FAILED.has(item.status) && !isProposed(item),
    ),
    hasProposal: deliveries.some(isProposed),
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

/** A delivery brings the rings, or brought them. */
export function isTaken(deliveries: readonly DeliveryTry[]): boolean {
  return deliveries.some(({ status }) => TAKEN.has(status));
}

/** What came of the last day that was booked for an order. */
export interface LastDelivery {
  /** The newest first, without those that were cancelled. */
  readonly deliveries: readonly DeliveryTry[];
  /** `YYYY-MM-DD`. The last one is a day that the store took back. */
  readonly dayCancelledByStore?: string;
}

/**
 * Rings that were to be delivered can be fetched as well: they came back from a delivery that failed, or the
 * store could not keep the day. The customer chooses.
 */
export function isFetchable({
  deliveries,
  dayCancelledByStore,
}: LastDelivery): boolean {
  return (
    dayCancelledByStore !== undefined ||
    deliveryProgress(deliveries).failedParcel === 'BACK'
  );
}

/**
 * The customer paid for a delivery and fetches the rings because the store did not manage the last one. After
 * a failure of their own the fee stays.
 */
export function isFeeOwed({
  deliveries,
  dayCancelledByStore,
}: LastDelivery): boolean {
  if (dayCancelledByStore) return true;
  const last = deliveries.find(({ status }) => FAILED.has(status));
  return last?.faultParty === ('MEMORA' satisfies FaultParty);
}

/** Too many failures by the customer: only the store hands the rings over (FUL-09). */
export function isStoreOnly(
  { customerFailures }: Pick<DeliveryProgress, 'customerFailures'>,
  maxFailures: number,
): boolean {
  return customerFailures >= maxFailures;
}
