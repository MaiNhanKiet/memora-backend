// gRPC contracts of what a shipper does with the own trips, mirrors proto/fulfillment/v1/shipper-trip.proto.
// The package name is FULFILLMENT_PACKAGE. `false` and an empty list are not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { DeliveryState } from './order-delivery.grpc';
import type { TripShift, TripState } from './trip-planning.grpc';

export const SHIPPER_TRIP_SERVICE_NAME = 'ShipperTripService';

/** NOW: published or on the way. HISTORY: closed in the last 30 days. */
export const SHIPPER_TRIP_SCOPES = ['NOW', 'HISTORY'] as const;
export type ShipperTripScope = (typeof SHIPPER_TRIP_SCOPES)[number];

/** FAILED: nobody took the rings. REJECTED: the recipient saw them and did not want them. */
export const DELIVERY_FAILURES = ['FAILED', 'REJECTED'] as const;
export type DeliveryFailure = (typeof DELIVERY_FAILURES)[number];

/** Why, by result. OTHER needs a note, REJECTED a note or a photo. */
export const NOT_DELIVERED_REASONS = {
  FAILED: [
    'CUSTOMER_ABSENT',
    'CUSTOMER_UNREACHABLE',
    'CUSTOMER_ASKED_LATER',
    'NO_CODE',
    'WRONG_ADDRESS',
    'PARCEL_PROBLEM',
    'NOT_ENOUGH_TIME',
    'OTHER',
  ],
  REJECTED: [
    'NOT_AS_ORDERED',
    'DAMAGED',
    'WRONG_SIZE',
    'CHANGED_MIND',
    'OTHER',
  ],
} as const satisfies Record<DeliveryFailure, readonly string[]>;
export type NotDeliveredReason =
  (typeof NOT_DELIVERED_REASONS)[DeliveryFailure][number];

export const SHIPPER_TRIP_LIMITS = {
  NOTE_LENGTH: 500,
  ARRIVING_MINUTES_MIN: 5,
  ARRIVING_MINUTES_MAX: 60,
  ARRIVING_MINUTES_DEFAULT: 20,
} as const;

/** TRIP_NOT_FOUND, TRIP_DATA_INVALID, TRIP_ORDER_NOT_READY and DELIVERY_NOT_FOUND come here too. */
export const SHIPPER_TRIP_REASONS = {
  /** 409: a trip starts on its own day. */
  NOT_TODAY: 'TRIP_NOT_TODAY',
  /** 409: it has started, so its parcels were complete. */
  STARTED: 'TRIP_STARTED',
  /** 409: another trip of this shipper is not closed. */
  STILL_OPEN: 'TRIP_STILL_OPEN',
  /** 409 with details, one for each order that is missing or not of the trip: `field` is its code or id. */
  PARCELS_DIFFER: 'TRIP_PARCELS_DIFFER',
  /** 409: it has not left, or it ended in another way. */
  NOT_ON_THE_WAY: 'DELIVERY_NOT_ON_THE_WAY',
  /** 409 with details: how many tries are left. */
  CODE_WRONG: 'DELIVERY_CODE_WRONG',
  /** 409: too many wrong ones. The Manager makes a new code. */
  CODE_LOCKED: 'DELIVERY_CODE_LOCKED',
  /** 409: the customer opens the page of the order, that makes one. */
  CODE_MISSING: 'DELIVERY_CODE_MISSING',
  /** 503: the codes cannot be read now. No try was counted. */
  CODES_UNAVAILABLE: 'DELIVERY_CODES_UNAVAILABLE',
  /** 412: not a private picture that this shipper uploaded. */
  EVIDENCE_NOT_USABLE: 'DELIVERY_EVIDENCE_NOT_USABLE',
} as const;

export interface ShipperTrip {
  tripId: string;
  tripCode: string;
  /** `YYYY-MM-DD` */
  tripDate: string;
  shift: TripShift;
  /** PUBLISHED, IN_PROGRESS, CLOSED. */
  status: TripState;
  stopCount?: number;
  /** Delivered, failed or rejected. */
  doneCount?: number;
  /** When it leaves the store, and when it has to be back. */
  startsAt: string;
  backBy: string;
  startedAt?: string;
  closedAt?: string;
}

export interface ShipperStop {
  stopNo: number;
  deliveryId: string;
  orderId: string;
  orderCode: string;
  recipientName: string;
  /** From here to `lng`: only until the trip is closed. */
  recipientPhone?: string;
  address?: string;
  addressNote?: string;
  lat?: number;
  lng?: number;
  /** What the customer was told. */
  estimatedFrom?: string;
  estimatedTo?: string;
  ringCount: number;
  status: DeliveryState;
  deliveredAt?: string;
  failureReason?: string;
  /** The Manager has the rings back. */
  returnedAt?: string;
  /** The Manager wrote down that they are lost. Instead of `returnedAt`. */
  lostAt?: string;
  /** What this shipper said about the parcel before the start, and when. */
  parcelIssue?: string;
  parcelIssueAt?: string;
  /** When the customer was told that the shipper is nearly there. */
  arrivingToldAt?: string;
}

export interface ShipperTripDetail {
  trip: ShipperTrip;
  /** In the order of driving. */
  stops?: ShipperStop[];
}

export interface ShipperTripListRequest {
  actor: VerifiedActor;
  scope?: ShipperTripScope;
}

export interface ShipperTripListResponse {
  items?: ShipperTrip[];
}

export interface ShipperTripRequest {
  actor: VerifiedActor;
  tripId: string;
}

export interface ShipperTripStartRequest {
  actor: VerifiedActor;
  tripId: string;
  /** Every parcel the shipper has checked: exactly the orders of the trip. */
  orderIds?: string[];
}

export interface ParcelIssueRequest {
  actor: VerifiedActor;
  deliveryId: string;
  note: string;
}

export interface ArrivalSoonRequest {
  actor: VerifiedActor;
  deliveryId: string;
  minutes?: number;
}

export interface DeliveryCompleteRequest {
  actor: VerifiedActor;
  deliveryId: string;
  /** Six digits. */
  code: string;
}

export interface DeliveryFailRequest {
  actor: VerifiedActor;
  deliveryId: string;
  result: DeliveryFailure;
  reason: NotDeliveredReason;
  note?: string;
  evidenceAssetId?: string;
}

export interface ShipperTripServiceHandler {
  listShipperTrips(
    request: ShipperTripListRequest,
  ): Promise<ShipperTripListResponse>;
  getShipperTrip(request: ShipperTripRequest): Promise<ShipperTripDetail>;
  startTrip(request: ShipperTripStartRequest): Promise<ShipperTripDetail>;
  reportParcelIssue(request: ParcelIssueRequest): Promise<ShipperTripDetail>;
  announceArrival(request: ArrivalSoonRequest): Promise<ShipperTripDetail>;
  completeDelivery(
    request: DeliveryCompleteRequest,
  ): Promise<ShipperTripDetail>;
  failDelivery(request: DeliveryFailRequest): Promise<ShipperTripDetail>;
}

export interface ShipperTripServiceClient {
  listShipperTrips(
    request: ShipperTripListRequest,
    metadata?: Metadata,
  ): Observable<ShipperTripListResponse>;
  getShipperTrip(
    request: ShipperTripRequest,
    metadata?: Metadata,
  ): Observable<ShipperTripDetail>;
  startTrip(
    request: ShipperTripStartRequest,
    metadata?: Metadata,
  ): Observable<ShipperTripDetail>;
  reportParcelIssue(
    request: ParcelIssueRequest,
    metadata?: Metadata,
  ): Observable<ShipperTripDetail>;
  announceArrival(
    request: ArrivalSoonRequest,
    metadata?: Metadata,
  ): Observable<ShipperTripDetail>;
  completeDelivery(
    request: DeliveryCompleteRequest,
    metadata?: Metadata,
  ): Observable<ShipperTripDetail>;
  failDelivery(
    request: DeliveryFailRequest,
    metadata?: Metadata,
  ): Observable<ShipperTripDetail>;
}
