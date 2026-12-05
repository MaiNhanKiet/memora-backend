import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { OrderDeliveryAddress } from '../commerce/ordering.grpc';
import type { VerifiedActor } from '../common/actor';

export const FULFILLMENT_PACKAGE = 'memora.fulfillment.v1';
export const FULFILLMENT_SERVICE_NAME = 'FulfillmentService';
export const PICKUP_HANDOVER_SERVICE_NAME = 'PickupHandoverService';
export const DELIVERY_SERVICE_NAME = 'DeliveryService';

export const DELIVERY_ASSIGNMENT_STATUSES = ['CREATED', 'ASSIGNED'] as const;
export type DeliveryAssignmentStatus =
  (typeof DELIVERY_ASSIGNMENT_STATUSES)[number];

export interface DeliveryRecipient {
  readonly name: string;
  readonly phone: string;
}

export interface DeliveryWindow {
  readonly date: string;
  readonly startTime: string;
  readonly endTime: string;
}

export interface CreateDeliveryRequest {
  readonly actor: VerifiedActor;
  readonly orderId: string;
  readonly window?: DeliveryWindow;
  readonly recipient?: DeliveryRecipient;
  readonly address?: OrderDeliveryAddress;
}

export interface DeliverySummary {
  readonly deliveryId: string;
  readonly orderId: string;
  readonly attemptNo: number;
  readonly status: string;
  readonly staffId?: string;
  readonly window?: DeliveryWindow;
}

export interface ListDeliveriesRequest {
  readonly actor: VerifiedActor;
  readonly status?: DeliveryAssignmentStatus;
  readonly assignee?: string;
  readonly page: number;
  readonly limit: number;
}

export interface ListDeliveriesResponse {
  readonly deliveries: readonly DeliverySummary[];
  readonly total: number;
}

export interface AssignDeliveryRequest {
  readonly actor: VerifiedActor;
  readonly deliveryId: string;
  readonly staffId: string;
}

export interface AssignDeliveryResponse {
  readonly deliveryId: string;
  readonly staffId: string;
  readonly assignedAt: string;
  readonly status: string;
}

export interface ListAssignedDeliveriesRequest {
  readonly actor: VerifiedActor;
  readonly status?: 'ASSIGNED';
}

export interface AssignedDelivery {
  readonly summary: DeliverySummary;
  readonly recipient: DeliveryRecipient;
  readonly address: OrderDeliveryAddress;
}

export interface ListAssignedDeliveriesResponse {
  readonly deliveries: readonly AssignedDelivery[];
}

export interface DeliveryServiceHandler {
  createDelivery(request: CreateDeliveryRequest): Promise<DeliverySummary>;
  listDeliveries(
    request: ListDeliveriesRequest,
  ): Promise<ListDeliveriesResponse>;
  assignDelivery(
    request: AssignDeliveryRequest,
  ): Promise<AssignDeliveryResponse>;
  listAssignedDeliveries(
    request: ListAssignedDeliveriesRequest,
  ): Promise<ListAssignedDeliveriesResponse>;
}

export interface DeliveryServiceClient {
  createDelivery(
    request: CreateDeliveryRequest,
    metadata?: Metadata,
  ): Observable<DeliverySummary>;
  listDeliveries(
    request: ListDeliveriesRequest,
    metadata?: Metadata,
  ): Observable<ListDeliveriesResponse>;
  assignDelivery(
    request: AssignDeliveryRequest,
    metadata?: Metadata,
  ): Observable<AssignDeliveryResponse>;
  listAssignedDeliveries(
    request: ListAssignedDeliveriesRequest,
    metadata?: Metadata,
  ): Observable<ListAssignedDeliveriesResponse>;
}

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
  readonly completedAt?: string;
}

export interface CreatePickupHandoverSessionRequest {
  actor: VerifiedActor;
  orderId: string;
  expectedSessionId?: string;
  reason?: string;
  claimId?: string;
}
export interface GetPickupHandoverSessionRequest {
  actor: VerifiedActor;
  sessionId: string;
  scope?: 'AFTER_SALES';
}
export interface VerifyPickupRecipientRequest {
  actor: VerifiedActor;
  sessionId: string;
  qrToken: string;
  scope?: 'AFTER_SALES';
}
export interface CompletePickupHandoverRequest {
  actor: VerifiedActor;
  sessionId: string;
  ringItemIds: string[];
  notes?: string;
  scope?: 'AFTER_SALES';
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
  verificationExpiresAt?: string;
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
  appointment?: PickupAppointment;
  availablePickupDates?: string[];
  orderStatus: string;
  handoverStatus: string;
  benefitActivationStatus?: string;
}
export interface PickupAppointment {
  appointmentId: string;
  date: string;
  status: string;
}
export interface SetPickupAppointmentRequest {
  actor: VerifiedActor;
  orderId: string;
  date: string;
  expectedAppointmentId?: string;
  expectUnscheduled?: boolean;
  reason?: string;
}
export interface PickupFollowUp {
  orderId: string;
  status: string;
  appointment?: PickupAppointment;
  readyEmailSentAt?: string;
}
export interface ListPickupFollowUpsRequest {
  orderIds: string[];
}
export interface ListPickupFollowUpsResponse {
  items: PickupFollowUp[];
}
export interface PickupHandoverServiceHandler {
  listPickupFollowUps(
    request: ListPickupFollowUpsRequest,
  ): Promise<ListPickupFollowUpsResponse>;
  setOwnPickupAppointment(
    request: SetPickupAppointmentRequest,
  ): Promise<PickupAppointment>;
  setManagedPickupAppointment(
    request: SetPickupAppointmentRequest,
  ): Promise<PickupAppointment>;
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
  listPickupFollowUps(
    request: ListPickupFollowUpsRequest,
    metadata?: Metadata,
  ): Observable<ListPickupFollowUpsResponse>;
  setOwnPickupAppointment(
    request: SetPickupAppointmentRequest,
    metadata?: Metadata,
  ): Observable<PickupAppointment>;
  setManagedPickupAppointment(
    request: SetPickupAppointmentRequest,
    metadata?: Metadata,
  ): Observable<PickupAppointment>;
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

export interface GetCancellationProductionSnapshotRequest {
  orderId: string;
}
export interface StopOrderForCancellationRequest {
  orderId: string;
  requestId: string;
  finalConfirmationId: string;
}
export interface CancellationProductionSnapshot {
  lockId: string;
  finalConfirmationId: string;
  workOrders?: {
    id: string;
    attemptId: string;
    status: string;
    stage?: string;
    started: boolean;
  }[];
  stage?: string;
  handoverAlreadyRecorded?: boolean;
}
export interface FulfillmentServiceHandler {
  getCancellationProductionSnapshot(
    request: GetCancellationProductionSnapshotRequest,
  ): Promise<CancellationProductionSnapshot>;
  stopOrderForCancellation(
    request: StopOrderForCancellationRequest,
  ): Promise<CancellationProductionSnapshot>;
  getFullOrderHandoverForRingItem(
    request: GetFullOrderHandoverForRingItemRequest,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
}

export interface FulfillmentServiceClient {
  getCancellationProductionSnapshot(
    request: GetCancellationProductionSnapshotRequest,
    metadata?: Metadata,
  ): Observable<CancellationProductionSnapshot>;
  stopOrderForCancellation(
    request: StopOrderForCancellationRequest,
    metadata?: Metadata,
  ): Observable<CancellationProductionSnapshot>;
  getFullOrderHandoverForRingItem(
    request: GetFullOrderHandoverForRingItemRequest,
    metadata?: Metadata,
  ): Observable<GetFullOrderHandoverForRingItemResponse>;
}
