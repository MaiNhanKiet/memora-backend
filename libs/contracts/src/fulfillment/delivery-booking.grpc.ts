// gRPC contracts of picking a delivery day, mirrors proto/fulfillment/v1/delivery-booking.proto. The
// package name is FULFILLMENT_PACKAGE. `false` and an empty list are not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { DeliveryShift, OrderDelivery } from './order-delivery.grpc';

export const DELIVERY_BOOKING_SERVICE_NAME = 'DeliveryBookingService';

/** Why a shift of a day cannot be chosen. */
export const DELIVERY_SLOT_BLOCKS = ['NO_SHIPPER', 'FULL'] as const;
export type DeliverySlotBlock = (typeof DELIVERY_SLOT_BLOCKS)[number];

export const DELIVERY_REASONS = {
  /** 400 with details. */
  DATA_INVALID: 'DELIVERY_DATA_INVALID',
  /** 409: the rings are not ready, or the order is collected at the store. */
  NOT_OPEN: 'DELIVERY_NOT_OPEN',
  /** 409: too soon, too late or a holiday. */
  DAY_NOT_BOOKABLE: 'DELIVERY_DAY_NOT_BOOKABLE',
  /** 409: nobody has the time for one more stop, or nobody works. */
  DAY_FULL: 'DELIVERY_DAY_FULL',
  /** 409: the booked day is past its cutoff, on a trip or out for delivery. */
  DATE_LOCKED: 'DELIVERY_DATE_LOCKED',
  /** 409: the last delivery failed and the rings are not back in the store. */
  PARCEL_NOT_BACK: 'DELIVERY_PARCEL_NOT_BACK',
  /** 409: it failed because of the customer too often; the rings are collected at the store. */
  STORE_ONLY: 'DELIVERY_STORE_ONLY',
  /** 409: the store proposed a delivery that the customer has to answer first. */
  PROPOSAL_OPEN: 'DELIVERY_PROPOSAL_OPEN',
  /** 409: the day changed all the time meanwhile, or the last payment is still being checked. */
  TRY_AGAIN: 'DELIVERY_TRY_AGAIN',
  /** 503: the driving times cannot be asked now. */
  ROUTE_UNAVAILABLE: 'ROUTE_SERVICE_UNAVAILABLE',
} as const;

export interface DeliverySlotListRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface DeliverySlotShift {
  shift: DeliveryShift;
  isFree?: boolean;
  /** Only when it is not free. */
  blockedBy?: DeliverySlotBlock;
}

export interface DeliverySlotDay {
  /** `YYYY-MM-DD` */
  date: string;
  /** 1 is Monday, 7 is Sunday. */
  weekday: number;
  shifts?: DeliverySlotShift[];
}

export interface DeliverySlotListResponse {
  /** Every day that can be chosen now, without holidays. */
  days?: DeliverySlotDay[];
  /** The hold or the booking of the order. */
  current?: OrderDelivery;
}

export interface DeliveryDayChooseRequest {
  actor: VerifiedActor;
  orderId: string;
  deliveryDate: string;
  shift: DeliveryShift;
}

export interface DeliveryBookingServiceHandler {
  listDeliverySlots(
    request: DeliverySlotListRequest,
  ): Promise<DeliverySlotListResponse>;
  chooseDeliveryDay(request: DeliveryDayChooseRequest): Promise<OrderDelivery>;
}

export interface DeliveryBookingServiceClient {
  listDeliverySlots(
    request: DeliverySlotListRequest,
    metadata?: Metadata,
  ): Observable<DeliverySlotListResponse>;
  chooseDeliveryDay(
    request: DeliveryDayChooseRequest,
    metadata?: Metadata,
  ): Observable<OrderDelivery>;
}
