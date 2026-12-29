// gRPC contracts of the deliveries as the shop sees them, mirrors proto/fulfillment/v1/staff-delivery.proto.
// The package name is FULFILLMENT_PACKAGE. An empty list is not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type { DeliveryShift, DeliveryState } from './order-delivery.grpc';

export const STAFF_DELIVERY_SERVICE_NAME = 'StaffDeliveryService';

export const STAFF_DELIVERY_LIMITS = {
  SEARCH_LENGTH: 100,
  REASON_LENGTH: 500,
} as const;

export const STAFF_DELIVERY_REASONS = {
  /** 400 with details. */
  DATA_INVALID: 'DELIVERY_DATA_INVALID',
  /** 404 */
  NOT_FOUND: 'DELIVERY_NOT_FOUND',
  /** 409: only a booking that is not out for delivery can be cancelled. */
  NOT_BOOKED: 'DELIVERY_NOT_BOOKED',
} as const;

export interface StaffDelivery {
  deliveryId: string;
  orderId: string;
  orderCode: string;
  recipientName: string;
  recipientPhone: string;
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
  returnedAt?: string;
  createdAt: string;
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

export interface StaffDeliveryServiceHandler {
  listStaffDeliveries(
    request: StaffDeliveryListRequest,
  ): Promise<PaginatedGrpcResult<StaffDelivery>>;
  cancelStaffDelivery(
    request: StaffDeliveryCancelRequest,
  ): Promise<StaffDelivery>;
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
}
