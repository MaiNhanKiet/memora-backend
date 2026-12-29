import {
  DELIVERY_REASONS,
  type DeliveryShift,
  type DeliveryState,
} from '@app/contracts';
import {
  addDays,
  bookingWindow,
  cutoffOf,
  type BookingRules,
} from '../../../shared/deliveries/delivery-days';
import type { RoadPoint } from '../../../shared/roads/road-point';

const MINUTE_MS = 60_000;

/** From the settings. */
export interface DeliveryRules extends BookingRules {
  readonly holidays: readonly string[];
  readonly holdMinutes: number;
  readonly stopMinutes: number;
  readonly maxCustomerFailures: number;
}

export interface DeliveryChoice {
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly shift: DeliveryShift;
}

export interface StoredDelivery extends DeliveryChoice {
  readonly id: string;
  readonly status: DeliveryState;
  readonly holdExpiresAt?: Date;
  readonly isOnTrip: boolean;
  readonly isCustomerFault: boolean;
  /** Only for a delivery that failed. */
  readonly isBackInStore: boolean;
}

export interface OrderToDeliver {
  readonly id: string;
  readonly code: string;
  readonly customerId: string;
  /** READY_FOR_FULFILLMENT, and not collected at the store. */
  readonly isOpen: boolean;
  /** Absent for an order that is collected at the store. */
  readonly point?: RoadPoint;
  readonly isPaidInFull: boolean;
  /** The customer can pay the balance at PayOS right now. */
  readonly hasOpenQr: boolean;
  /** All of them, without CANCELLED. */
  readonly deliveries: readonly StoredDelivery[];
}

/** Every day a customer can choose now. */
export function openDays(now: Date, rules: DeliveryRules): string[] {
  const { from } = bookingWindow(now, rules);
  return Array.from({ length: rules.bookingDays }, (_, index) =>
    addDays(from, index),
  ).filter((day) => !rules.holidays.includes(day));
}

export function holdOf(order: OrderToDeliver): StoredDelivery | undefined {
  return order.deliveries.find(({ status }) => status === 'HOLD');
}

function bookingOf(order: OrderToDeliver): StoredDelivery | undefined {
  return order.deliveries.find(
    ({ status }) => status === 'BOOKED' || status === 'OUT_FOR_DELIVERY',
  );
}

/** What another day would take the place of. A booking stays until the balance of a later hold is paid. */
export function currentDelivery(
  order: OrderToDeliver,
): StoredDelivery | undefined {
  const [hold, booking] = [holdOf(order), bookingOf(order)];
  return order.isPaidInFull ? (booking ?? hold) : (hold ?? booking);
}

/** The customer chose this before, and it still stands. */
export function chosenBefore(
  order: OrderToDeliver,
  { date, shift }: DeliveryChoice,
  now: Date,
): StoredDelivery | undefined {
  const current = currentDelivery(order);
  if (!order.isOpen || current?.date !== date || current.shift !== shift) {
    return undefined;
  }
  // A hold that ended, or one that nothing has to be paid for any more, becomes something new.
  const isStanding =
    current.status !== 'HOLD' ||
    (!order.isPaidInFull && now < (current.holdExpiresAt ?? now));
  return isStanding ? current : undefined;
}

/** Why no day can be chosen at all: a code of `DELIVERY_REASONS`. */
export function pickingRefusal(
  order: OrderToDeliver,
  { cutoffTime, maxCustomerFailures }: DeliveryRules,
  now: Date,
): string | undefined {
  if (!order.isOpen) return DELIVERY_REASONS.NOT_OPEN;
  const { deliveries } = order;
  const booking = bookingOf(order);
  if (
    booking &&
    (booking.status === 'OUT_FOR_DELIVERY' ||
      booking.isOnTrip ||
      now >= cutoffOf(booking.date, cutoffTime))
  ) {
    return DELIVERY_REASONS.DATE_LOCKED;
  }
  if (deliveries.some(({ status }) => status === 'PROPOSED')) {
    return DELIVERY_REASONS.PROPOSAL_OPEN;
  }
  const failed = deliveries.filter(
    ({ status }) => status === 'FAILED' || status === 'REJECTED',
  );
  const byCustomer = failed.filter(({ isCustomerFault }) => isCustomerFault);
  if (byCustomer.length >= maxCustomerFailures) {
    return DELIVERY_REASONS.STORE_ONLY;
  }
  return failed.some(({ isBackInStore }) => !isBackInStore)
    ? DELIVERY_REASONS.PARCEL_NOT_BACK
    : undefined;
}

/**
 * Never after the cutoff of the day. While a QR of the balance is open the end stays where it was:
 * choosing again and again does not keep a place for ever, and the QR ends at the same moment.
 */
export function holdEnd(
  order: OrderToDeliver,
  date: string,
  { cutoffTime, holdMinutes }: DeliveryRules,
  now: Date,
): Date {
  const earlier = order.hasOpenQr ? holdOf(order)?.holdExpiresAt : undefined;
  const ends = [
    earlier ?? new Date(now.getTime() + holdMinutes * MINUTE_MS),
    cutoffOf(date, cutoffTime),
  ];
  return ends[0] < ends[1] ? ends[0] : ends[1];
}
