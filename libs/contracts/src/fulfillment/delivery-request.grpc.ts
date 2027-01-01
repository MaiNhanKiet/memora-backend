// gRPC contracts of what customers ask the store for about a delivery, mirrors
// proto/fulfillment/v1/delivery-request.proto. The package name is FULFILLMENT_PACKAGE. `false`, 0 and an
// empty list are not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type {
  DeliveryRequest,
  DeliveryRequestAddress,
  DeliveryRequestState,
  DeliveryRequestType,
  DeliveryShift,
  OrderDelivery,
} from './order-delivery.grpc';
import type { TripShift } from './trip-planning.grpc';

export const DELIVERY_REQUEST_SERVICE_NAME = 'DeliveryRequestService';

export const DELIVERY_REQUEST_LIMITS = {
  NOTE_LENGTH: 500,
  /** Technical limit: requests decided at once. */
  DECIDED: 200,
} as const;

/**
 * Why a request does not fit into the afternoon. NOT_POSSIBLE: its order cannot be delivered today any
 * more. NO_SHIPPER: nobody without a published trip works. NO_ROOM: not even alone. OTHERS_FIRST: it
 * would, but more requests fit without it.
 */
export const SAME_DAY_CAUSES = [
  'NOT_POSSIBLE',
  'NO_SHIPPER',
  'NO_ROOM',
  'OTHERS_FIRST',
] as const;
export type SameDayCause = (typeof SAME_DAY_CAUSES)[number];

/** Also those of DELIVERY_REASONS, where a day or an order cannot be delivered. */
export const DELIVERY_REQUEST_REASONS = {
  /** 400 with details. */
  DATA_INVALID: 'DELIVERY_REQUEST_DATA_INVALID',
  /** 404 */
  NOT_FOUND: 'DELIVERY_REQUEST_NOT_FOUND',
  /** 409: a request of the other type is open. */
  OPEN: 'DELIVERY_REQUEST_OPEN',
  /** 409: it is answered, accepted or withdrawn already. */
  ANSWERED: 'DELIVERY_REQUEST_ANSWERED',
  /** 409: the store has not proposed anything yet. */
  NOT_PROPOSED: 'DELIVERY_REQUEST_NOT_PROPOSED',
  /** 409: requests for the same day are decided together. */
  NOT_SUPPORT: 'DELIVERY_REQUEST_NOT_SUPPORT',
  /** 409: the customer holds a day and has not paid yet. */
  HOLD_OPEN: 'DELIVERY_HOLD_OPEN',
  /** 409: the balance is paid or a delivery was booked, so the address and the fee stay (FUL-13). */
  FEE_LOCKED: 'DELIVERY_FEE_LOCKED',
  /** 409: there and back takes longer than the shift has, so no day has room for it. */
  WAY_TOO_LONG: 'DELIVERY_WAY_TOO_LONG',
  /** 409: the address has a fee already, so the customer can choose it alone. */
  ADDRESS_IN_AREA: 'DELIVERY_ADDRESS_IN_AREA',
  /** 409: the QR of the balance was paid in this moment. Nothing else changed. */
  ALREADY_PAID: 'ORDER_ALREADY_PAID',
  /** 409: too late today, a holiday, or nobody drives this afternoon. */
  SAME_DAY_CLOSED: 'SAME_DAY_CLOSED',
  /** 409: only what is paid and booked from tomorrow on can come today. */
  SAME_DAY_NOT_BOOKED: 'SAME_DAY_NOT_BOOKED',
  /** 409: customers can still ask. */
  DECISION_EARLY: 'SAME_DAY_DECISION_EARLY',
  /** 409: the hour for it is over, the open ones are declined. */
  DECISION_LATE: 'SAME_DAY_DECISION_LATE',
  /** 409: an approved request is not open any more. */
  CHANGED: 'SAME_DAY_REQUESTS_CHANGED',
  /** 409 with details, one for each approved request that has no room: `field` is its order code. */
  NOT_FITTING: 'SAME_DAY_NOT_FITTING',
} as const;

export interface DeliveryRequestCreateRequest {
  actor: VerifiedActor;
  orderId: string;
  requestType: DeliveryRequestType;
  /** Needed for SUPPORT. */
  customerNote?: string;
  /** SUPPORT: beyond the last band of the fees. */
  deliveryAddress?: DeliveryRequestAddress;
}

export interface OwnDeliveryRequestRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
}

export interface DeliveryProposalRespondRequest extends OwnDeliveryRequestRequest {
  accept?: boolean;
}

/** As the shop sees it. */
export interface ListedDeliveryRequest {
  request: DeliveryRequest;
  orderId: string;
  orderCode: string;
  customerName: string;
  recipientName: string;
  recipientPhone?: string;
  /** Of the order as it is now. Absent: it is to be collected at the store. */
  orderAddress?: DeliveryRequestAddress;
  /** By road from the store to where the customer wants it. Absent when OSRM does not answer. */
  distanceKm?: number;
  /** The day that is booked now. */
  booking?: OrderDelivery;
  /** Nothing is left to pay. */
  isPaid?: boolean;
  /** The fee and the address can still change. */
  canChangeFee?: boolean;
}

export interface DeliveryRequestListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  requestType?: DeliveryRequestType;
  status?: DeliveryRequestState;
}

export interface DeliveryProposeRequest {
  actor: VerifiedActor;
  requestId: string;
  deliveryDate: string;
  shift: DeliveryShift;
  /** Needed with an address of its own, refused when the balance is paid. Absent: the fee of the order. */
  feeVnd?: string;
  note?: string;
}

export interface DeliveryRequestRejectRequest {
  actor: VerifiedActor;
  requestId: string;
  /** The customer reads it. */
  replyNote: string;
}

export interface SameDayPlanRequest {
  actor: VerifiedActor;
}

export interface SameDayFit {
  request: ListedDeliveryRequest;
  fits?: boolean;
  /** Only when it does not fit. */
  cause?: SameDayCause;
}

export interface SameDayStop {
  orderId: string;
  orderCode: string;
  address: string;
  /** Absent: it was booked for today before. */
  requestId?: string;
  estimatedAt: string;
}

export interface SameDayTrip {
  shift: TripShift;
  /** Driving and stops, until back in the store. */
  minutes: number;
  startsAt: string;
  backBy: string;
  stops?: SameDayStop[];
}

/** The afternoon of today as it would be with the requests that fit. Nothing is saved. */
export interface SameDayPlan {
  /** `YYYY-MM-DD` */
  date: string;
  decideFrom: string;
  decideUntil: string;
  /** Oldest first. */
  requests?: SameDayFit[];
  trips?: SameDayTrip[];
}

export interface SameDayDecideRequest {
  actor: VerifiedActor;
  /** The others of today are declined. */
  approve?: string[];
  /** For those that are declined; needed when there is one. */
  replyNote?: string;
}

export interface SameDayDecision {
  requests?: ListedDeliveryRequest[];
}

export interface DeliveryRequestServiceHandler {
  createDeliveryRequest(
    request: DeliveryRequestCreateRequest,
  ): Promise<DeliveryRequest>;
  cancelDeliveryRequest(
    request: OwnDeliveryRequestRequest,
  ): Promise<DeliveryRequest>;
  respondDeliveryProposal(
    request: DeliveryProposalRespondRequest,
  ): Promise<DeliveryRequest>;
  listDeliveryRequests(
    request: DeliveryRequestListRequest,
  ): Promise<PaginatedGrpcResult<ListedDeliveryRequest>>;
  proposeDelivery(
    request: DeliveryProposeRequest,
  ): Promise<ListedDeliveryRequest>;
  rejectDeliveryRequest(
    request: DeliveryRequestRejectRequest,
  ): Promise<ListedDeliveryRequest>;
  getSameDayPlan(request: SameDayPlanRequest): Promise<SameDayPlan>;
  decideSameDayRequests(
    request: SameDayDecideRequest,
  ): Promise<SameDayDecision>;
}

export interface DeliveryRequestServiceClient {
  createDeliveryRequest(
    request: DeliveryRequestCreateRequest,
    metadata?: Metadata,
  ): Observable<DeliveryRequest>;
  cancelDeliveryRequest(
    request: OwnDeliveryRequestRequest,
    metadata?: Metadata,
  ): Observable<DeliveryRequest>;
  respondDeliveryProposal(
    request: DeliveryProposalRespondRequest,
    metadata?: Metadata,
  ): Observable<DeliveryRequest>;
  listDeliveryRequests(
    request: DeliveryRequestListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<ListedDeliveryRequest>>;
  proposeDelivery(
    request: DeliveryProposeRequest,
    metadata?: Metadata,
  ): Observable<ListedDeliveryRequest>;
  rejectDeliveryRequest(
    request: DeliveryRequestRejectRequest,
    metadata?: Metadata,
  ): Observable<ListedDeliveryRequest>;
  getSameDayPlan(
    request: SameDayPlanRequest,
    metadata?: Metadata,
  ): Observable<SameDayPlan>;
  decideSameDayRequests(
    request: SameDayDecideRequest,
    metadata?: Metadata,
  ): Observable<SameDayDecision>;
}
