// gRPC contracts of planning the delivery trips, mirrors proto/fulfillment/v1/trip-planning.proto. The
// package name is FULFILLMENT_PACKAGE. `false` and an empty list are not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { DeliveryShift, DeliveryState } from './order-delivery.grpc';

export const TRIP_PLANNING_SERVICE_NAME = 'TripPlanningService';

/** A trip is one of the two; ALL_DAY of a customer means either, ALL_DAY of a shipper means both. */
export const TRIP_SHIFTS = ['MORNING', 'AFTERNOON'] as const;
export type TripShift = (typeof TRIP_SHIFTS)[number];

/** PUBLISHED: the shipper and the customers know it. */
export const TRIP_STATES = [
  'DRAFT',
  'PUBLISHED',
  'IN_PROGRESS',
  'CLOSED',
  'CANCELLED',
] as const;
export type TripState = (typeof TRIP_STATES)[number];

/**
 * Why a booking has no trip. NEW: no plan has looked at it yet. TAKEN_OFF: it was on a trip that was
 * cancelled, or its stop was left out. The last plan of the day found NO_SHIPPER without a trip in its
 * shift, or NO_ROOM. TOO_LATE: its shift has left.
 */
export const NO_TRIP_CAUSES = [
  'NEW',
  'TAKEN_OFF',
  'NO_SHIPPER',
  'NO_ROOM',
  'TOO_LATE',
] as const;
export type NoTripCause = (typeof NO_TRIP_CAUSES)[number];

export const TRIP_LIMITS = {
  REASON_LENGTH: 500,
  STOPS: 50,
} as const;

export const TRIP_REASONS = {
  /** 400 with details. */
  DATA_INVALID: 'TRIP_DATA_INVALID',
  /** 404 */
  NOT_FOUND: 'TRIP_NOT_FOUND',
  /** 409: customers can still book the day. */
  DAY_OPEN: 'TRIP_DAY_OPEN',
  /** 409: the shift has left the store already. */
  SHIFT_LEFT: 'TRIP_SHIFT_LEFT',
  /** 409: only the stops of a DRAFT can change, and only a DRAFT is published. */
  NOT_DRAFT: 'TRIP_NOT_DRAFT',
  /** 409: nothing to publish. */
  EMPTY: 'TRIP_EMPTY',
  /** 409: it has started, or it is cancelled. */
  NOT_CHANGEABLE: 'TRIP_NOT_CHANGEABLE',
  /** 409 with details, one for each delivery that cannot be a stop of it: `field` is its id. */
  STOP_NOT_POSSIBLE: 'TRIP_STOP_NOT_POSSIBLE',
  /** 409 with details: the minutes it takes and the minutes there are. */
  TOO_LONG: 'TRIP_TOO_LONG',
  /** 409: a trip of the afternoon waits for the requests of the same day, and until they are decided. */
  TOO_EARLY: 'TRIP_TOO_EARLY',
  /** 409: not active any more, or not working in that shift. */
  SHIPPER_OFF: 'TRIP_SHIPPER_OFF',
  /** 409: does not work in that shift, or has another trip in it. */
  SHIPPER_NOT_FREE: 'TRIP_SHIPPER_NOT_FREE',
  /** 409 with details, one for each order that is not ready or not paid in full. */
  ORDER_NOT_READY: 'TRIP_ORDER_NOT_READY',
  /** 409: only a trip that has started is closed. */
  NOT_STARTED: 'TRIP_NOT_STARTED',
  /** 409 with details, one for each order that is still out, or neither back nor lost: `field` is its code. */
  PARCELS_OPEN: 'TRIP_PARCELS_OPEN',
  /** 409: bookings changed all the time meanwhile. */
  TRY_AGAIN: 'TRIP_TRY_AGAIN',
} as const;

export interface DeliveryTrip {
  tripId: string;
  /** `TRIP-311226-S1`: S is the morning, C the afternoon. */
  tripCode: string;
  /** `YYYY-MM-DD` */
  tripDate: string;
  shift: TripShift;
  status: TripState;
  shipperUserId: string;
  shipperName: string;
  stopCount?: number;
  /** Driving and stops, until back in the store. Absent without stops, or when OSRM does not answer. */
  minutes?: number;
  /** When it leaves the store, and when it has to be back. */
  startsAt: string;
  backBy: string;
}

export interface UnassignedDelivery {
  deliveryId: string;
  orderId: string;
  orderCode: string;
  recipientName: string;
  recipientPhone?: string;
  address: string;
  shift: DeliveryShift;
  cause: NoTripCause;
}

export interface TripStop {
  stopNo: number;
  deliveryId: string;
  orderId: string;
  orderCode: string;
  recipientName: string;
  recipientPhone?: string;
  address: string;
  addressNote?: string;
  lat: number;
  lng: number;
  /** What the customer is told, or will be when the trip is published. */
  estimatedFrom?: string;
  estimatedTo?: string;
  ringCount: number;
  status: DeliveryState;
  isPaid?: boolean;
  deliveredAt?: string;
  failureReason?: string;
  /** CUSTOMER or MEMORA; absent while nobody has said it. */
  faultParty?: string;
  /** What the shipper wrote about it, and their photo. The link ends after ten minutes. */
  failureNote?: string;
  evidenceUrl?: string;
  /** The rings are back in the store. */
  returnedAt?: string;
  /** They are lost: the Manager wrote it down then. Instead of `returnedAt`. */
  lostAt?: string;
  /** What the shipper last said about the parcel before the start, and when. */
  parcelIssue?: string;
  parcelIssueAt?: string;
  /** When the customer was told that the shipper is nearly there. */
  arrivingToldAt?: string;
  /**
   * OUT_FOR_DELIVERY: too many wrong codes, so it needs a new one. Absent when the codes cannot be read
   * now.
   */
  isCodeLocked?: boolean;
}

export interface TripCandidate {
  shipperUserId: string;
  fullName: string;
}

export interface DeliveryTripDetail {
  trip: DeliveryTrip;
  stops?: TripStop[];
  /** Who works in the shift and has no trip in it. Empty from the start of the trip on. */
  candidates?: TripCandidate[];
}

export interface TripListRequest {
  actor: VerifiedActor;
  date: string;
  shift?: TripShift;
  status?: TripState;
}

export interface TripListResponse {
  items?: DeliveryTrip[];
  /** Bookings of the day without a trip, whatever `status` says. */
  unassigned?: UnassignedDelivery[];
  isPlanned?: boolean;
  /** From then on no customer books the day, so it can be planned. Absent when the settings do not answer. */
  plannedFrom?: string;
  /** Requests for this very day that nobody has decided. No trip of its afternoon is published before. */
  waitingSameDayCount?: number;
}

export interface TripRequest {
  actor: VerifiedActor;
  tripId: string;
}

export interface TripPlanRequest {
  actor: VerifiedActor;
  date: string;
}

/** The day after the plan. */
export interface TripPlanResponse {
  leftOutCount?: number;
  items?: DeliveryTrip[];
  unassigned?: UnassignedDelivery[];
}

export interface TripStopsSetRequest {
  actor: VerifiedActor;
  tripId: string;
  /** All of them, in the order of driving. */
  deliveryIds?: string[];
}

export interface TripReassignRequest {
  actor: VerifiedActor;
  tripId: string;
  shipperUserId: string;
  reason: string;
}

export interface TripCancelRequest {
  actor: VerifiedActor;
  tripId: string;
  reason: string;
}

export interface TripPlanningServiceHandler {
  listTrips(request: TripListRequest): Promise<TripListResponse>;
  getTrip(request: TripRequest): Promise<DeliveryTripDetail>;
  planTrips(request: TripPlanRequest): Promise<TripPlanResponse>;
  setTripStops(request: TripStopsSetRequest): Promise<DeliveryTripDetail>;
  publishTrip(request: TripRequest): Promise<DeliveryTripDetail>;
  reassignTrip(request: TripReassignRequest): Promise<DeliveryTripDetail>;
  cancelTrip(request: TripCancelRequest): Promise<DeliveryTripDetail>;
  closeTrip(request: TripRequest): Promise<DeliveryTripDetail>;
}

export interface TripPlanningServiceClient {
  listTrips(
    request: TripListRequest,
    metadata?: Metadata,
  ): Observable<TripListResponse>;
  getTrip(
    request: TripRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripDetail>;
  planTrips(
    request: TripPlanRequest,
    metadata?: Metadata,
  ): Observable<TripPlanResponse>;
  setTripStops(
    request: TripStopsSetRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripDetail>;
  publishTrip(
    request: TripRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripDetail>;
  reassignTrip(
    request: TripReassignRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripDetail>;
  cancelTrip(
    request: TripCancelRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripDetail>;
  closeTrip(
    request: TripRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripDetail>;
}
