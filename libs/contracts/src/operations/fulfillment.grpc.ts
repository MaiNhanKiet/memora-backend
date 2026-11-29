import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const FULFILLMENT_PACKAGE = 'memora.fulfillment.v1';
export const FULFILLMENT_SERVICE_NAME = 'FulfillmentService';
export const PICKUP_HANDOVER_SERVICE_NAME = 'PickupHandoverService';

export interface GetFullOrderHandoverForRingItemRequest {
  readonly ringItemId: string;
  readonly handoverId?: string;
}

export interface GetFullOrderHandoverForRingItemResponse {
  readonly completed: boolean;
  readonly orderId?: string;
  readonly handoverId?: string;
  readonly handoverType?: string;
  readonly items?: HandoverRingVersion[];
  readonly finalConfirmationId?: string;
}

export interface CreatePickupHandoverSessionRequest {
  actor: VerifiedActor;
  orderId: string;
}
export interface GetPickupHandoverSessionRequest {
  actor: VerifiedActor;
  sessionId: string;
}
export interface VerifyPickupRecipientRequest {
  actor: VerifiedActor;
  sessionId: string;
  qrToken: string;
}
export interface CompletePickupHandoverRequest {
  actor: VerifiedActor;
  sessionId: string;
  ringItemIds: string[];
  notes?: string;
}
export interface GetPickupHandoverStatusRequest {
  actor: VerifiedActor;
  orderId: string;
}
export interface PickupHandoverSessionResponse {
  sessionId: string;
  status: string;
  expiresAt: string;
  qrToken?: string;
  verifiedAt?: string;
}
export interface HandoverRingVersion {
  ringItemId: string;
  ringItemVersionId: string;
}
export interface CompletePickupHandoverResponse {
  handoverId: string;
  completedAt: string;
  orderStatus: string;
}
export interface GetPickupHandoverStatusResponse {
  status: string;
  sessionId?: string;
  handoverId?: string;
  completedAt?: string;
}
export interface PickupHandoverServiceHandler {
  createPickupHandoverSession(
    request: CreatePickupHandoverSessionRequest,
  ): Promise<PickupHandoverSessionResponse>;
  getPickupHandoverSession(
    request: GetPickupHandoverSessionRequest,
  ): Promise<PickupHandoverSessionResponse>;
  verifyPickupRecipient(
    request: VerifyPickupRecipientRequest,
  ): Promise<PickupHandoverSessionResponse>;
  completePickupHandover(
    request: CompletePickupHandoverRequest,
  ): Promise<CompletePickupHandoverResponse>;
  getPickupHandoverStatus(
    request: GetPickupHandoverStatusRequest,
  ): Promise<GetPickupHandoverStatusResponse>;
}

export interface PickupHandoverServiceClient {
  createPickupHandoverSession(
    request: CreatePickupHandoverSessionRequest,
    metadata?: Metadata,
  ): Observable<PickupHandoverSessionResponse>;
  getPickupHandoverSession(
    request: GetPickupHandoverSessionRequest,
    metadata?: Metadata,
  ): Observable<PickupHandoverSessionResponse>;
  verifyPickupRecipient(
    request: VerifyPickupRecipientRequest,
    metadata?: Metadata,
  ): Observable<PickupHandoverSessionResponse>;
  completePickupHandover(
    request: CompletePickupHandoverRequest,
    metadata?: Metadata,
  ): Observable<CompletePickupHandoverResponse>;
  getPickupHandoverStatus(
    request: GetPickupHandoverStatusRequest,
    metadata?: Metadata,
  ): Observable<GetPickupHandoverStatusResponse>;
}

export interface FulfillmentServiceHandler {
  getFullOrderHandoverForRingItem(
    request: GetFullOrderHandoverForRingItemRequest,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
}

export interface FulfillmentServiceClient {
  getFullOrderHandoverForRingItem(
    request: GetFullOrderHandoverForRingItemRequest,
    metadata?: Metadata,
  ): Observable<GetFullOrderHandoverForRingItemResponse>;
}
