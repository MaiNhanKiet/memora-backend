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
}
