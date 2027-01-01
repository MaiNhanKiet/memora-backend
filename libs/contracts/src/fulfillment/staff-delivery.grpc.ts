// gRPC contracts of the deliveries as the shop sees them, mirrors proto/fulfillment/v1/staff-delivery.proto.
// The package name is FULFILLMENT_PACKAGE. An empty list is not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type {
  DeliveryShift,
  DeliveryState,
  FaultParty,
} from './order-delivery.grpc';

export const STAFF_DELIVERY_SERVICE_NAME = 'StaffDeliveryService';

export const STAFF_DELIVERY_LIMITS = {
  SEARCH_LENGTH: 100,
  REASON_LENGTH: 500,
  NOTE_LENGTH: 500,
} as const;

/** LOST: the store does not get the rings back, also when the recipient had refused them. */
export const PARCEL_CONDITIONS = ['INTACT', 'DAMAGED', 'LOST'] as const;
export type ParcelCondition = (typeof PARCEL_CONDITIONS)[number];

export const STAFF_DELIVERY_REASONS = {
  /** 400 with details. */
  DATA_INVALID: 'DELIVERY_DATA_INVALID',
  /** 404 */
  NOT_FOUND: 'DELIVERY_NOT_FOUND',
  /** 409: only a booking that is not out for delivery can be cancelled. */
  NOT_BOOKED: 'DELIVERY_NOT_BOOKED',
  /** 409: only a delivery that failed comes back. */
  NOT_FAILED: 'DELIVERY_NOT_FAILED',
  /** 409: it is back already, and something else was written then. */
  ALREADY_BACK: 'DELIVERY_ALREADY_BACK',
  /** 409: the store staff leave this parcel to the Manager. */
  NEEDS_MANAGER: 'DELIVERY_RETURN_NEEDS_MANAGER',
} as const;

export interface StaffDelivery {
  deliveryId: string;
  orderId: string;
  orderCode: string;
  recipientName: string;
  recipientPhone?: string;
  /** Absent: the customer collects the order since then. */
  address?: string;
  /** `YYYY-MM-DD` */
  deliveryDate: string;
  shift: DeliveryShift;
  status: DeliveryState;
  tripId?: string;
  tripCode?: string;
  stopNo?: number;
  estimatedFrom?: string;
  estimatedTo?: string;
  deliveredAt?: string;
  failureReason?: string;
  /** CUSTOMER or MEMORA; absent while nobody has said it. */
  faultParty?: string;
  /** The rings are back in the store. A parcel has this one or `lostAt`. */
  returnedAt?: string;
  createdAt: string;
  /** What the shipper wrote about a delivery that failed. */
  failureNote?: string;
  /** Their photo of it. The link ends after ten minutes. */
  evidenceUrl?: string;
  /** How the rings came back or that they did not, and what the Manager wrote then. */
  returnCondition?: ParcelCondition;
  returnNote?: string;
  /** When the Manager wrote down that the parcel is lost. */
  lostAt?: string;
}

export interface StaffDeliveryListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  status?: DeliveryState;
  /** Delivery days, `YYYY-MM-DD`, both included. */
  from?: string;
  to?: string;
  /** Part of the order code, the name or the phone number of the recipient. */
  search?: string;
}

export interface StaffDeliveryCancelRequest {
  actor: VerifiedActor;
  deliveryId: string;
  reason: string;
}

export interface StaffDeliveryRequest {
  actor: VerifiedActor;
  deliveryId: string;
}

export interface StaffDeliveryReturnRequest {
  actor: VerifiedActor;
  deliveryId: string;
  condition: ParcelCondition;
  /**
   * Needed while nobody has said it. Otherwise it corrects what the shipper said. A LOST parcel is always
   * the fault of MEMORA.
   */
  faultParty?: FaultParty;
  /** Needed for LOST. */
  note?: string;
  /** Only INTACT, of a delivery whose fault is known and that did not fail because of damage. */
  byStoreStaff?: boolean;
}

export interface StaffDeliveryServiceHandler {
  listStaffDeliveries(
    request: StaffDeliveryListRequest,
  ): Promise<PaginatedGrpcResult<StaffDelivery>>;
  cancelStaffDelivery(
    request: StaffDeliveryCancelRequest,
  ): Promise<StaffDelivery>;
  renewDeliveryCode(request: StaffDeliveryRequest): Promise<StaffDelivery>;
  returnDelivery(request: StaffDeliveryReturnRequest): Promise<StaffDelivery>;
}

export interface StaffDeliveryServiceClient {
  listStaffDeliveries(
    request: StaffDeliveryListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<StaffDelivery>>;
  cancelStaffDelivery(
    request: StaffDeliveryCancelRequest,
    metadata?: Metadata,
  ): Observable<StaffDelivery>;
  renewDeliveryCode(
    request: StaffDeliveryRequest,
    metadata?: Metadata,
  ): Observable<StaffDelivery>;
  returnDelivery(
    request: StaffDeliveryReturnRequest,
    metadata?: Metadata,
  ): Observable<StaffDelivery>;
}
