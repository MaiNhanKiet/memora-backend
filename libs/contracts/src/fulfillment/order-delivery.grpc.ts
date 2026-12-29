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
 * STORE_DECIDES: they are back or lost, the store decides. REWORK: a Jeweler works on them or makes them
 * again. CHOOSE_DATE, COLLECT_AT_STORE: the customer.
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
  /** They are lost: the store wrote it down then. Instead of `returnedAt`. */
  lostAt?: string;
  /** BOOKED, only in OrderDetail: until then the customer can pick another day. Absent when it is fixed. */
  changeableUntil?: string;
  /** Only of the last one, when it is FAILED or REJECTED and the order still waits for it. */
  nextStep?: DeliveryNextStep;
  /** Only for staff, when it is on a trip. */
  tripId?: string;
  tripCode?: string;
}

/**
 * What a customer asks the store for. SAME_DAY: the booked rings this afternoon. SUPPORT: a day or an
 * address that cannot be chosen alone.
 */
export const DELIVERY_REQUEST_TYPES = ['SAME_DAY', 'SUPPORT'] as const;
export type DeliveryRequestType = (typeof DELIVERY_REQUEST_TYPES)[number];

/** Open: PENDING waits for the store, PROPOSED for the customer or for the money of the day they took. */
export const DELIVERY_REQUEST_STATES = [
  'PENDING',
  'PROPOSED',
  'CONFIRMED',
  'REJECTED',
  'CANCELLED',
] as const;
export type DeliveryRequestState = (typeof DELIVERY_REQUEST_STATES)[number];

/** As `OrderAddress`. 0 is not on the wire. */
export interface DeliveryRequestAddress {
  address: string;
  lat?: number;
  lng?: number;
  note?: string;
}

export interface DeliveryRequest {
  requestId: string;
  requestType: DeliveryRequestType;
  status: DeliveryRequestState;
  customerNote?: string;
  /** SUPPORT: where the rings should go instead of the address of the order. */
  deliveryAddress?: DeliveryRequestAddress;
  /** What the store offers or booked. PROPOSED: not answered yet; HOLD: accepted and not paid. */
  delivery?: OrderDelivery;
  /** With `delivery` of a SUPPORT request: what the delivery costs. */
  feeVnd?: string;
  /** What the store says, also with a proposal. */
  replyNote?: string;
  createdAt: string;
  repliedAt?: string;
}
