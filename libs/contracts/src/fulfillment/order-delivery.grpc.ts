// What the V3 orders and deliveries share, mirrors proto/fulfillment/v1/order-delivery.proto. The package
// name is FULFILLMENT_PACKAGE.

/** What a customer chooses. ALL_DAY is delivered in one of the two. */
export const DELIVERY_SHIFTS = ['MORNING', 'AFTERNOON', 'ALL_DAY'] as const;
export type DeliveryShift = (typeof DELIVERY_SHIFTS)[number];

export const DELIVERY_STATES = [
  'PROPOSED',
  'HOLD',
  'BOOKED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED',
  'REJECTED',
  'CANCELLED',
] as const;
export type DeliveryState = (typeof DELIVERY_STATES)[number];

/** Whose fault it is that a delivery failed. */
export const FAULT_PARTIES = ['CUSTOMER', 'MEMORA'] as const;
export type FaultParty = (typeof FAULT_PARTIES)[number];

/**
 * What follows a delivery that failed. WAIT_FOR_RETURN: the rings are on their way to the store.
 * STORE_DECIDES: they are back, the store checks them. REWORK: a Jeweler works on them again. CHOOSE_DATE,
 * COLLECT_AT_STORE: the customer.
 */
export const DELIVERY_NEXT_STEPS = [
  'WAIT_FOR_RETURN',
  'STORE_DECIDES',
  'REWORK',
  'CHOOSE_DATE',
  'COLLECT_AT_STORE',
] as const;
export type DeliveryNextStep = (typeof DELIVERY_NEXT_STEPS)[number];

/** One try to deliver an order. */
export interface OrderDelivery {
  deliveryId: string;
  /** `YYYY-MM-DD` */
  deliveryDate: string;
  shift: DeliveryShift;
  status: DeliveryState;
  /** Only while it is HOLD. */
  holdExpiresAt?: string;
  /** The time the customer was told, from the moment its trip is published. */
  estimatedFrom?: string;
  estimatedTo?: string;
  deliveredAt?: string;
  failureReason?: string;
  /** The rings are back in the store. */
  returnedAt?: string;
  /** BOOKED, only in OrderDetail: until then the customer can pick another day. Absent when it is fixed. */
  changeableUntil?: string;
  /** Only of the last one, when it is FAILED or REJECTED and the order still waits for it. */
  nextStep?: DeliveryNextStep;
  /** Only for staff, when it is on a trip. */
  tripId?: string;
  tripCode?: string;
}
