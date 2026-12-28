import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { OrderDeliveryAddress } from '../commerce/ordering.grpc';
import type { VerifiedActor } from '../common/actor';

export const FULFILLMENT_PACKAGE = 'memora.fulfillment.v1';
export const FULFILLMENT_SERVICE_NAME = 'FulfillmentService';
export const PICKUP_HANDOVER_SERVICE_NAME = 'PickupHandoverService';
export const DELIVERY_SERVICE_NAME = 'DeliveryService';
export const DELIVERY_AREA_SERVICE_NAME = 'DeliveryAreaService';
export const UNBOOKED_DELIVERY_SERVICE_NAME = 'UnbookedDeliveryService';
/** Stable 503 message for the VietMap-backed address lookups; the Gateway lets it through. */
export const ADDRESS_LOOKUP_UNAVAILABLE = 'ADDRESS_LOOKUP_UNAVAILABLE';

export const DELIVERY_ASSIGNMENT_STATUSES = ['CREATED', 'ASSIGNED'] as const;
export type DeliveryAssignmentStatus =
  (typeof DELIVERY_ASSIGNMENT_STATUSES)[number];

/** Statuses FULFI-007 can filter by: the open ones plus failed and returned deliveries. */
export const DELIVERY_LIST_STATUSES = [
  ...DELIVERY_ASSIGNMENT_STATUSES,
  'DELIVERY_FAILED',
  'RETURN_TO_STORE',
  'RETURNED_TO_STORE',
] as const;
export type DeliveryListStatus = (typeof DELIVERY_LIST_STATUSES)[number];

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
  /** Set once the attempt failed (from the delivery row). */
  readonly failedAt?: string;
  /** Set once the Store received the returned parcel (STORE_RETURN_RECEIVE event). */
  readonly returnedAt?: string;
  /** Id of the Store return-receipt event, when present. */
  readonly returnReceiptId?: string;
  /** ListDeliveries only: D-1 window notice of the current appointment. */
  readonly windowNotice?: DeliveryWindowNotice;
  /** ListDeliveries only: latest customer answer for the current appointment. */
  readonly windowResponse?: DeliveryWindowResponse;
  /** ListDeliveries only: the appointment changed after a window notice was sent. */
  readonly rescheduledAfterNotice?: boolean;
  /** ListDeliveries only: the order's current SCHEDULED delivery appointment (unschedule guard). */
  readonly appointmentId?: string;
  /** ListDeliveries only (B10): reason the shipper recorded when the attempt failed. */
  readonly failureReason?: string;
  /** ListDeliveries only (B10): false only after the Manager confirmed a MEMORA fault. */
  readonly attemptCounted?: boolean;
  /** ListDeliveries only (B10): the Manager confirmed or rejected the MEMORA-fault reason. */
  readonly faultReviewed?: boolean;
  /** ListDeliveries only (B10): failed with a MEMORA-fault reason the Manager has not reviewed yet. */
  readonly requiresMemoraFaultConfirmation?: boolean;
  /** D-GAP-02, shipper reads only: business order number from Commerce; absent when unavailable. */
  readonly orderNo?: string;
}

export interface DeliveryWindowNotice {
  readonly status: 'PENDING' | 'SENT' | 'FAILED';
  readonly sentAt?: string;
}

export interface ListDeliveriesRequest {
  readonly actor: VerifiedActor;
  readonly status?: DeliveryListStatus;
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

/** M7 R3: the action names GetOwnDelivery lists in appliedRequests. */
export const OWN_DELIVERY_APPLIED_ACTIONS = [
  'STAFF_RECEIVE',
  'REPORT_DISPATCH_EXCEPTION',
  'START_TRIP',
  'REPORT_DELAY',
  'REPORT_INCIDENT',
  'VERIFY_RECIPIENT',
  'COMPLETE_DELIVERY',
  'REPORT_FAILED',
] as const;
export type OwnDeliveryAppliedAction =
  (typeof OWN_DELIVERY_APPLIED_ACTIONS)[number];

export const OWN_DELIVERY_SESSION_STATUSES = [
  'CREATED',
  'VERIFIED',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
] as const;

export interface GetOwnDeliveryRequest {
  readonly actor: VerifiedActor;
  readonly deliveryId: string;
}

/** D-PRIV: the coarse location the shipper keeps once customer contact data is hidden. */
export interface OwnDeliveryArea {
  readonly city?: string;
  readonly ward?: string;
  readonly district?: string;
}

export interface OwnDeliveryStop {
  readonly deliveryId: string;
  readonly orderId: string;
  readonly attemptNo: number;
  readonly status: string;
  readonly tripId?: string;
  readonly stopSequence?: number;
  readonly window?: DeliveryWindow;
  /** D-PRIV: absent once the trip is CLOSED (piiHidden). */
  readonly recipient?: DeliveryRecipient;
  /** D-PRIV: absent once the trip is CLOSED (piiHidden). */
  readonly address?: OrderDeliveryAddress;
  /** D-PRIV: ward, district and city, always present. */
  readonly area?: OwnDeliveryArea;
  /** D-PRIV: recipient name, phone and detailed address are hidden. */
  readonly piiHidden?: boolean;
  /** SHIP-MAP: the pinned delivery point; absent when piiHidden. */
  readonly location?: GeoPoint;
  /** D-GAP-01: only while the trip is PUBLISHED. */
  readonly pickupEligibility?: ShipperEligibility;
  /** D-GAP-02: business order number; absent when Commerce cannot answer. */
  readonly orderNo?: string;
  /** DEL-BE-01, detail only: may the shipper scan the recipient QR now. */
  readonly verifyEligibility?: ShipperEligibility;
  /** DEL-BE-01, detail only: may the shipper complete the handover now. */
  readonly completeEligibility?: ShipperEligibility;
}

export interface OwnDeliveryCustody {
  /** Absent when the shipper only reported a dispatch exception. */
  readonly scannedAt?: string;
  readonly packageCode: string;
  readonly sealCode: string;
  readonly condition: string;
  readonly exceptionId?: string;
  readonly recoveryId?: string;
  /** D-GAP-04: when the Store released the package on this trip (STORE_RELEASE). */
  readonly releasedAt?: string;
  /** D-GAP-04: package and seal codes from the trip manifest. */
  readonly expected?: OwnDeliveryPackageCodes;
  /** D-GAP-04: what the shipper scanned on receipt (STAFF_RECEIVE). */
  readonly received?: OwnDeliveryCustodyReceipt;
  /** D-GAP-04: the shipper's latest dispatch exception on this trip. */
  readonly reported?: OwnDeliveryCustodyReport;
  /** D-GAP-04: custody events of this delivery on its current trip, oldest first. */
  readonly events?: readonly OwnDeliveryCustodyEvent[];
}

export interface OwnDeliveryPackageCodes {
  readonly packageCode: string;
  readonly sealCode: string;
}

export interface OwnDeliveryCustodyReceipt {
  readonly packageCode: string;
  readonly sealCode: string;
  readonly condition: string;
  readonly at: string;
}

export const DISPATCH_EXCEPTION_STATUSES = ['OPEN', 'RESOLVED'] as const;
export type DispatchExceptionStatus =
  (typeof DISPATCH_EXCEPTION_STATUSES)[number];

export interface OwnDeliveryCustodyReport {
  readonly exceptionId: string;
  readonly issueCode?: string;
  /** Absent for MISSING_PACKAGE: no physical package was observed. */
  readonly packageCode?: string;
  readonly sealCode?: string;
  readonly condition: string;
  readonly at: string;
  readonly status: DispatchExceptionStatus;
  readonly resolvedAt?: string;
}

export const OWN_DELIVERY_CUSTODY_EVENT_TYPES = [
  'STORE_RELEASE',
  'STAFF_RECEIVE',
  'DISPATCH_EXCEPTION',
  'STORE_RETURN_RECEIVE',
] as const;
export type OwnDeliveryCustodyEventType =
  (typeof OWN_DELIVERY_CUSTODY_EVENT_TYPES)[number];

export interface OwnDeliveryCustodyEvent {
  readonly type: OwnDeliveryCustodyEventType;
  readonly at: string;
  readonly issueCode?: string;
  readonly condition?: string;
  /** DISPATCH_EXCEPTION only. */
  readonly status?: DispatchExceptionStatus;
  readonly resolvedAt?: string;
}

export const OWN_DELIVERY_TIMELINE_TYPES = [
  'STORE_RELEASE',
  'STAFF_RECEIVE',
  'DISPATCH_EXCEPTION',
  'TRIP_STARTED',
  'QR_VERIFIED',
  'HANDED_OVER',
  'DELIVERY_FAILED',
  'OPERATIONAL_RETURN',
  'STORE_RETURN_RECEIVE',
  'TRIP_CLOSED',
] as const;
export type OwnDeliveryTimelineType =
  (typeof OWN_DELIVERY_TIMELINE_TYPES)[number];

export const OWN_DELIVERY_TIMELINE_ACTORS = [
  'STORE',
  'SHIPPER',
  'MANAGER',
] as const;

export interface OwnDeliveryTimelineEvent {
  readonly type: OwnDeliveryTimelineType;
  readonly at: string;
  /** Role only, never a person. Absent when the record does not say. */
  readonly actorRole?: (typeof OWN_DELIVERY_TIMELINE_ACTORS)[number];
}

export interface OwnDeliveryHandoverSession {
  readonly sessionId: string;
  /** One of OWN_DELIVERY_SESSION_STATUSES. */
  readonly status: string;
  readonly verifiedAt?: string;
  readonly expiresAt: string;
  /** D-QR: end of the 15-minute window after the QR scan (verifiedAt + 15 minutes). */
  readonly verificationExpiresAt?: string;
  /** D-QR, display only: COMPLETE_DELIVERY would pass its QR and trip checks now. */
  readonly canComplete?: boolean;
}

export interface OwnDeliveryHandover {
  readonly handoverRecordId: string;
  readonly completedAt: string;
  readonly actualRecipientName?: string;
  readonly actualRecipientRelation?: string;
}

export interface OwnDeliveryFailure {
  readonly failedAt: string;
  readonly reasonCode: string;
  readonly note?: string;
}

export interface AppliedDeliveryRequest {
  readonly action: OwnDeliveryAppliedAction;
  readonly requestId: string;
  readonly appliedAt: string;
}

/** D-S6: the attempt this redelivery replaces (no customer data). */
export interface OwnDeliveryPreviousAttempt {
  readonly deliveryId: string;
  readonly attemptNo: number;
  readonly status: string;
  readonly failureReason?: string;
}

/** D-S6: the delivery appointment the attempt is booked on. */
export interface OwnDeliveryAppointment {
  readonly appointmentId: string;
  /** YYYY-MM-DD */
  readonly date: string;
  readonly window?: DeliveryWindow;
  readonly status: string;
}

/** D-S6: redelivery fee state, never the amount. */
export const OWN_DELIVERY_REDELIVERY_FEES = ['FREE', 'PAID', 'UNPAID'] as const;
export type OwnDeliveryRedeliveryFee =
  (typeof OWN_DELIVERY_REDELIVERY_FEES)[number];

/** D-S7/S8: the Store received the package back (STORE_RETURN_RECEIVE) on this trip. */
export interface OwnDeliveryReturnReceipt {
  readonly receiptId: string;
  readonly receivedAt: string;
}

/** D-RING: a ring of the package; never price or engraving content. */
export interface OwnDeliveryRing {
  readonly ringItemId: string;
  readonly itemNo: number;
  readonly materialName?: string;
  readonly size?: number;
  /** D-GAP-06: ring template name; absent when Commerce cannot answer. */
  readonly templateName?: string;
}

/** D-B1: KNOWN when Commerce answered, UNKNOWN when it could not be read. */
export const FULFILLMENT_MODE_CHANGE_STATUSES = ['KNOWN', 'UNKNOWN'] as const;
export type FulfillmentModeChangeStatus =
  (typeof FULFILLMENT_MODE_CHANGE_STATUSES)[number];

/** D-B1: same shape as Commerce FulfillmentModeChange. */
export interface OwnDeliveryFulfillmentModeChange {
  readonly originalMode: string;
  readonly changedAt: string;
  readonly reason: string;
}

export interface OwnDeliveryDetail {
  readonly delivery: OwnDeliveryStop;
  readonly custody?: OwnDeliveryCustody;
  readonly handoverSession?: OwnDeliveryHandoverSession;
  readonly handover?: OwnDeliveryHandover;
  readonly failure?: OwnDeliveryFailure;
  readonly appliedRequests: readonly AppliedDeliveryRequest[];
  /** DEL-BE-03: business milestones of this attempt on its current trip, oldest first. */
  readonly timeline?: readonly OwnDeliveryTimelineEvent[];
  readonly previousAttempt?: OwnDeliveryPreviousAttempt;
  readonly nextDeliveryId?: string;
  readonly appointment?: OwnDeliveryAppointment;
  /** Absent on a first attempt (no redelivery fee applies). */
  readonly redeliveryFee?: OwnDeliveryRedeliveryFee;
  readonly returnReceipt?: OwnDeliveryReturnReceipt;
  readonly rings?: readonly OwnDeliveryRing[];
  readonly fulfillmentModeChange?: OwnDeliveryFulfillmentModeChange;
  readonly fulfillmentModeChangeStatus?: FulfillmentModeChangeStatus;
  /** SHIP-MAP: absent when the Store is not configured. */
  readonly store?: ShipperStore;
}

export interface DeliveryServiceHandler {
  checkDeliveryPickupFallback(
    request: DeliveryPickupFallbackRequest,
  ): Promise<DeliveryPickupFallbackProof>;
  prepareRedelivery(
    request: PrepareRedeliveryRequest,
  ): Promise<PrepareRedeliveryResponse>;
  getRedeliveryPaymentContext(
    request: GetRedeliveryPaymentContextRequest,
  ): Promise<GetRedeliveryPaymentContextResponse>;
  reportDeliveryFailed(
    request: ReportDeliveryFailedRequest,
  ): Promise<ReportDeliveryFailedResponse>;
  verifyDeliveryRecipient(
    request: VerifyDeliveryRecipientRequest,
  ): Promise<PickupHandoverSessionResponse>;
  completeDelivery(
    request: CompleteDeliveryRequest,
  ): Promise<CompleteDeliveryResponse>;
  recordDeliveryCustody(
    request: RecordDeliveryCustodyRequest,
  ): Promise<DeliveryCustodyResponse>;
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
  unscheduleDelivery(
    request: UnscheduleDeliveryRequest,
  ): Promise<UnscheduleDeliveryResponse>;
  getOwnDelivery(request: GetOwnDeliveryRequest): Promise<OwnDeliveryDetail>;
}

export interface DeliveryServiceClient {
  checkDeliveryPickupFallback(
    request: DeliveryPickupFallbackRequest,
    metadata?: Metadata,
  ): Observable<DeliveryPickupFallbackProof>;
  prepareRedelivery(
    request: PrepareRedeliveryRequest,
    metadata?: Metadata,
  ): Observable<PrepareRedeliveryResponse>;
  getRedeliveryPaymentContext(
    request: GetRedeliveryPaymentContextRequest,
    metadata?: Metadata,
  ): Observable<GetRedeliveryPaymentContextResponse>;
  reportDeliveryFailed(
    request: ReportDeliveryFailedRequest,
    metadata?: Metadata,
  ): Observable<ReportDeliveryFailedResponse>;
  verifyDeliveryRecipient(
    request: VerifyDeliveryRecipientRequest,
    metadata?: Metadata,
  ): Observable<PickupHandoverSessionResponse>;
  completeDelivery(
    request: CompleteDeliveryRequest,
    metadata?: Metadata,
  ): Observable<CompleteDeliveryResponse>;
  recordDeliveryCustody(
    request: RecordDeliveryCustodyRequest,
    metadata?: Metadata,
  ): Observable<DeliveryCustodyResponse>;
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
  unscheduleDelivery(
    request: UnscheduleDeliveryRequest,
    metadata?: Metadata,
  ): Observable<UnscheduleDeliveryResponse>;
  getOwnDelivery(
    request: GetOwnDeliveryRequest,
    metadata?: Metadata,
  ): Observable<OwnDeliveryDetail>;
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
  readonly memoryActivationOutcome?: 'RETRYING' | 'FAILED';
  readonly deliveryProof?: DeliveryProofDetail;
}

/** Recipient and address recorded when a home delivery was completed. */
export interface DeliveryProofDetail {
  readonly actualRecipientName?: string;
  readonly actualRecipientRelation?: string;
  readonly deliveredAddress?: DeliveryChangeAddress;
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
  /** Set for an AFTER_SALES_RETURN session of a claim. */
  claimId?: string;
}
/** MF03-PICKUP01: ring issues the Store may report at the pickup counter. */
export const PICKUP_RING_ISSUES = ['RING_MISSING', 'RING_DAMAGED'] as const;
export type PickupRingIssue = (typeof PICKUP_RING_ISSUES)[number];
export const PICKUP_EXCEPTION_STATUSES = [
  'RECOVERY_IN_PROGRESS',
  'RECOVERED',
] as const;
export interface ReportPickupExceptionRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
  issueCode: PickupRingIssue;
  ringItemIds: readonly string[];
  note: string;
  evidenceBytes?: Uint8Array;
  evidenceContentType?: string;
}
export interface GetPickupExceptionRequest {
  actor: VerifiedActor;
  orderId: string;
  exceptionId: string;
}
/** 07: OPEN = recovery not finished (default), ALL = every pickup exception of the order. */
export const PICKUP_EXCEPTION_LIST_FILTERS = ['OPEN', 'ALL'] as const;
export type PickupExceptionListFilter =
  (typeof PICKUP_EXCEPTION_LIST_FILTERS)[number];
export interface ListPickupExceptionsRequest {
  actor: VerifiedActor;
  orderId: string;
  status?: PickupExceptionListFilter;
}
export interface ListPickupExceptionsResponse {
  items: PickupException[];
}
export interface PickupException {
  exceptionId: string;
  orderId: string;
  issueCode: PickupRingIssue;
  ringItemIds: string[];
  note: string;
  status: (typeof PICKUP_EXCEPTION_STATUSES)[number];
  recoveryId: string;
  productionExceptionIds: string[];
  /** Pickup sessions (and their QR) the report cancelled. */
  revokedSessionIds: string[];
  reportedByUserId: string;
  reportedAt: string;
  hasEvidence: boolean;
  /** Short-lived signed URL of the evidence photo. */
  evidenceUrl?: string;
}
export interface ListPickupHandoverSessionsRequest {
  actor: VerifiedActor;
  orderId: string;
}
export interface PickupHandoverSessionSummary {
  sessionId: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  verifiedAt?: string;
  completedAt?: string;
  replaceable: boolean;
}
export interface ListPickupHandoverSessionsResponse {
  items: PickupHandoverSessionSummary[];
}
export interface PickupHandoverSessionDetail {
  sessionId: string;
  orderId: string;
  status: string;
  expiresAt: string;
  verifiedAt?: string;
  verificationExpiresAt?: string;
  completedAt?: string;
  handoverRecorded: boolean;
  handoverId?: string;
  ringItems: HandoverRingVersion[];
}
export const DELIVERY_WINDOW_RESPONSES = ['OK', 'NOT_AVAILABLE'] as const;
export type DeliveryWindowAnswer = (typeof DELIVERY_WINDOW_RESPONSES)[number];
export interface RespondDeliveryWindowRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
  response: DeliveryWindowAnswer;
  note?: string;
  expectedAppointmentId?: string;
  /**
   * The D-1 notice the customer answers (DeliveryAppointment.windowNoticeId). The Gateway requires
   * it; a different or missing current notice is 409 WINDOW_NOTICE_CHANGED:<currentId|NONE>.
   */
  expectedNoticeId?: string;
}
export interface DeliveryWindowResponse {
  requestId: string;
  appointmentId: string;
  response: DeliveryWindowAnswer;
  note?: string;
  respondedAt: string;
  /** RespondDeliveryWindow only: the D-1 notice answered. */
  windowNoticeId?: string;
  /** 04b: NOT_AVAILABLE took the delivery off its DRAFT trip (no fee, not a counted failure). */
  deliveryUnscheduled?: boolean;
  /** 04b: declines the order may still make after this one (set when deliveryUnscheduled). */
  declinesRemaining?: number;
  /** 04b: this decline was the last allowed; home delivery is closed and the order goes to Store pickup. */
  homeDeliveryClosed?: boolean;
}
/**
 * 04b (decision 10/12/2026): a delivery trip is published only once the D-1 answer deadline
 * (20:00 Asia/Ho_Chi_Minh the day before trip_date) has passed; the message is
 * `TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE:<deadline ISO>`.
 */
export const TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE =
  'TRIP_PUBLISH_BEFORE_RESPONSE_DEADLINE';
/** 04 (decision 10/12/2026): stale or missing D-1 notice; the message is `WINDOW_NOTICE_CHANGED:<currentId|NONE>`. */
export const WINDOW_NOTICE_CHANGED = 'WINDOW_NOTICE_CHANGED';
/** 04b (decision 10/12/2026): at most this many NOT_AVAILABLE declines per order. */
export const MAX_DELIVERY_DECLINES = 2;
/** 04b: 409 of a home-delivery booking after MAX_DELIVERY_DECLINES declines (the order goes to Store pickup). */
export const DELIVERY_DECLINE_LIMIT_REACHED = 'DELIVERY_DECLINE_LIMIT_REACHED';
/** 04b: appointment status of a booking the customer declined (NOT_AVAILABLE) before the D-1 deadline. */
export const APPOINTMENT_CANCELLED_BY_CUSTOMER = 'CANCELLED_BY_CUSTOMER';
export interface ListDeliveryChangesRequest {
  actor: VerifiedActor;
  orderId: string;
}
export interface DeliveryChangeDetail extends DeliveryChangeStatus {
  address?: DeliveryChangeAddress;
  recipient?: DeliveryChangeRecipient;
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionReason?: string;
}
export interface ListDeliveryChangesResponse {
  items: DeliveryChangeDetail[];
}
export interface HandoverRingVersion {
  ringItemId: string;
  ringItemVersionId: string;
}
export interface CompletePickupHandoverResponse {
  handoverId: string;
  completedAt: string;
  orderStatus: string;
  claimId?: string;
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
  deliveryAppointment?: DeliveryAppointment;
  availableDeliveryDates?: string[];
  redeliveryId?: string;
  redeliveryAmountDue?: number;
  rebookReason?: 'OPERATIONAL' | 'CUSTOMER_REDELIVERY';
  deliveryAddress?: DeliveryChangeAddress;
  deliveryRecipient?: DeliveryChangeRecipient;
  deliveryChange?: DeliveryChangeStatus;
  benefitActivationStatus?: string;
  deliveryProof?: DeliveryProofDetail;
}

export interface SetDeliveryAppointmentRequest {
  actor: VerifiedActor;
  orderId: string;
  date: string;
  expectedAppointmentId?: string;
  requestId: string;
  latitude: number;
  longitude: number;
  expectedRedeliveryId?: string;
}

export interface DeliveryAppointment {
  appointmentId: string;
  date: string;
  status: string;
  paymentDeadlineAt: string;
  latitude: number;
  longitude: number;
  estimatedArrivalAt?: string;
  etaUpdatedAt?: string;
  /** Window of the latest sent D-1 reminder, for example "09:00–12:00". */
  timeWindow?: string;
  /** Id of the current D-1 window notice the customer received (expectedNoticeId of window-response). */
  windowNoticeId?: string;
}
export const DELIVERY_FOLLOW_UP_OUTCOMES = [
  'CONTACTED',
  'UNREACHABLE',
] as const;
export type DeliveryFollowUpOutcome =
  (typeof DELIVERY_FOLLOW_UP_OUTCOMES)[number];
export interface ListDeliveryFollowUpsRequest {
  actor: VerifiedActor;
  orderIds?: string[];
  allPending?: boolean;
}
export interface ListDeliveryFollowUpsResponse {
  items: DeliveryFollowUp[];
}
export interface RecordDeliveryFollowUpRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
  outcome: DeliveryFollowUpOutcome;
  note?: string;
}
export interface DeliveryFollowUp {
  orderId: string;
  status: 'AWAITING_DATE' | 'NEEDS_DATE_CONTACT';
  dueAt: string;
  lastContactAt?: string;
  lastOutcome?: DeliveryFollowUpOutcome;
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
export const PICKUP_DAY_MAX_LIMIT = 50;
export interface ListPickupAppointmentsOnDateRequest {
  date: string;
  page?: number;
  limit?: number;
}
export interface PickupDayItem {
  appointmentId: string;
  orderId: string;
  orderNo: string;
  date: string;
  appointmentStatus: string;
  ringCount: number;
  readyForPickup: boolean;
  fullyPaid: boolean;
  invoiceIssued: boolean;
  handoverStatus: string;
  pickupBlocked: boolean;
  orderStatus: string;
  orderKnown: boolean;
}
export interface ListPickupAppointmentsOnDateResponse {
  items: PickupDayItem[];
  page: number;
  limit: number;
  total: number;
}
export const UNCLAIMED_CASE_DECISIONS = [
  'EXTEND',
  'FOLLOW_UP',
  'CANCEL',
] as const;
export type UnclaimedCaseDecisionCode =
  (typeof UNCLAIMED_CASE_DECISIONS)[number];
export const UNCLAIMED_CASE_DISPOSITIONS = [
  'HOLD',
  'SCRAP',
  'RECYCLE_MATERIAL',
] as const;
export type UnclaimedCaseDisposition =
  (typeof UNCLAIMED_CASE_DISPOSITIONS)[number];
export type UnclaimedCaseState = 'OPEN' | 'EXTENDED' | 'CANCELLED' | 'CLOSED';
export interface UnclaimedCaseDecision {
  requestId: string;
  decision: UnclaimedCaseDecisionCode;
  reason: string;
  decidedAt: string;
  decidedByUserId: string;
  extendedUntil?: string;
  disposition?: UnclaimedCaseDisposition;
}
export const UNCLAIMED_REMINDER_TYPES = [
  'DAY_3',
  'DAY_7',
  'DAY_14',
  'DAY_30',
  'EXTENSION',
] as const;
export type UnclaimedReminderType = (typeof UNCLAIMED_REMINDER_TYPES)[number];
export interface UnclaimedCaseReminder {
  type: UnclaimedReminderType;
  sentAt: string;
}
export interface UnclaimedCase {
  orderId: string;
  orderNumber?: string;
  openedAt: string;
  state: UnclaimedCaseState;
  latestDecision?: UnclaimedCaseDecision;
  readyEmailSentAt?: string;
  orderStatus?: string;
  fullyPaid?: boolean;
  reminders: UnclaimedCaseReminder[];
}
export interface ListUnclaimedCasesRequest {
  actor: VerifiedActor;
  state?: string;
  page: number;
  limit: number;
}
export interface ListUnclaimedCasesResponse {
  items: UnclaimedCase[];
  total: number;
  page: number;
  limit: number;
}
export interface DecideUnclaimedCaseRequest {
  actor: VerifiedActor;
  orderId: string;
  decision: string;
  reason: string;
  extendedUntil?: string;
  approvedCost?: number;
  costEvidence?: string;
  disposition?: string;
  requestId?: string;
}
export interface UnclaimedCaseDecisionResponse {
  orderId: string;
  state: UnclaimedCaseState;
  decision: UnclaimedCaseDecision;
  cancellationRequestId?: string;
  cancellationStatus?: string;
}
export interface PickupHandoverServiceHandler {
  listUnclaimedCases(
    request: ListUnclaimedCasesRequest,
  ): Promise<ListUnclaimedCasesResponse>;
  decideUnclaimedCase(
    request: DecideUnclaimedCaseRequest,
  ): Promise<UnclaimedCaseDecisionResponse>;
  respondDeliveryWindow(
    request: RespondDeliveryWindowRequest,
  ): Promise<DeliveryWindowResponse>;
  listDeliveryChanges(
    request: ListDeliveryChangesRequest,
  ): Promise<ListDeliveryChangesResponse>;
  getPickupHandoverSessionForStaff(
    request: GetPickupHandoverSessionRequest,
  ): Promise<PickupHandoverSessionDetail>;
  listPickupHandoverSessionsForStaff(
    request: ListPickupHandoverSessionsRequest,
  ): Promise<ListPickupHandoverSessionsResponse>;
  reportPickupException(
    request: ReportPickupExceptionRequest,
  ): Promise<PickupException>;
  getPickupException(
    request: GetPickupExceptionRequest,
  ): Promise<PickupException>;
  listPickupExceptions(
    request: ListPickupExceptionsRequest,
  ): Promise<ListPickupExceptionsResponse>;
  requestDeliveryChange(
    request: RequestDeliveryChangeRequest,
  ): Promise<DeliveryChangeStatus>;
  decideDeliveryChange(
    request: DecideDeliveryChangeRequest,
  ): Promise<DeliveryChangeStatus>;
  issueDeliveryQrReissueChallenge(
    request: IssueDeliveryQrReissueChallengeRequest,
  ): Promise<DeliveryQrReissueChallenge>;
  reissueDeliveryQr(
    request: ReissueDeliveryQrRequest,
  ): Promise<DeliveryQrReissueResponse>;
  listDeliveryFollowUps(
    request: ListDeliveryFollowUpsRequest,
  ): Promise<ListDeliveryFollowUpsResponse>;
  recordDeliveryFollowUp(
    request: RecordDeliveryFollowUpRequest,
  ): Promise<DeliveryFollowUp>;
  setOwnDeliveryAppointment(
    request: SetDeliveryAppointmentRequest,
  ): Promise<DeliveryAppointment>;
  listPickupFollowUps(
    request: ListPickupFollowUpsRequest,
  ): Promise<ListPickupFollowUpsResponse>;
  listPickupAppointmentsOnDate(
    request: ListPickupAppointmentsOnDateRequest,
  ): Promise<ListPickupAppointmentsOnDateResponse>;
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
  listUnclaimedCases(
    request: ListUnclaimedCasesRequest,
    metadata?: Metadata,
  ): Observable<ListUnclaimedCasesResponse>;
  decideUnclaimedCase(
    request: DecideUnclaimedCaseRequest,
    metadata?: Metadata,
  ): Observable<UnclaimedCaseDecisionResponse>;
  respondDeliveryWindow(
    request: RespondDeliveryWindowRequest,
    metadata?: Metadata,
  ): Observable<DeliveryWindowResponse>;
  listDeliveryChanges(
    request: ListDeliveryChangesRequest,
    metadata?: Metadata,
  ): Observable<ListDeliveryChangesResponse>;
  getPickupHandoverSessionForStaff(
    request: GetPickupHandoverSessionRequest,
    metadata?: Metadata,
  ): Observable<PickupHandoverSessionDetail>;
  listPickupHandoverSessionsForStaff(
    request: ListPickupHandoverSessionsRequest,
    metadata?: Metadata,
  ): Observable<ListPickupHandoverSessionsResponse>;
  reportPickupException(
    request: ReportPickupExceptionRequest,
    metadata?: Metadata,
  ): Observable<PickupException>;
  getPickupException(
    request: GetPickupExceptionRequest,
    metadata?: Metadata,
  ): Observable<PickupException>;
  listPickupExceptions(
    request: ListPickupExceptionsRequest,
    metadata?: Metadata,
  ): Observable<ListPickupExceptionsResponse>;
  requestDeliveryChange(
    request: RequestDeliveryChangeRequest,
    metadata?: Metadata,
  ): Observable<DeliveryChangeStatus>;
  decideDeliveryChange(
    request: DecideDeliveryChangeRequest,
    metadata?: Metadata,
  ): Observable<DeliveryChangeStatus>;
  issueDeliveryQrReissueChallenge(
    request: IssueDeliveryQrReissueChallengeRequest,
    metadata?: Metadata,
  ): Observable<DeliveryQrReissueChallenge>;
  reissueDeliveryQr(
    request: ReissueDeliveryQrRequest,
    metadata?: Metadata,
  ): Observable<DeliveryQrReissueResponse>;
  listDeliveryFollowUps(
    request: ListDeliveryFollowUpsRequest,
    metadata?: Metadata,
  ): Observable<ListDeliveryFollowUpsResponse>;
  recordDeliveryFollowUp(
    request: RecordDeliveryFollowUpRequest,
    metadata?: Metadata,
  ): Observable<DeliveryFollowUp>;
  setOwnDeliveryAppointment(
    request: SetDeliveryAppointmentRequest,
    metadata?: Metadata,
  ): Observable<DeliveryAppointment>;
  listPickupFollowUps(
    request: ListPickupFollowUpsRequest,
    metadata?: Metadata,
  ): Observable<ListPickupFollowUpsResponse>;
  listPickupAppointmentsOnDate(
    request: ListPickupAppointmentsOnDateRequest,
    metadata?: Metadata,
  ): Observable<ListPickupAppointmentsOnDateResponse>;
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

export interface DeliveryChangeAddress extends OrderDeliveryAddress {
  latitude: number;
  longitude: number;
}
export interface DeliveryChangeRecipient {
  name: string;
  phone: string;
}
export interface RequestDeliveryChangeRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
  expectedAppointmentId?: string;
  address?: DeliveryChangeAddress;
  recipient?: DeliveryChangeRecipient;
}
export interface DecideDeliveryChangeRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
  expectedAppointmentId?: string;
  decision: 'APPROVE' | 'REJECT';
  reason: string;
}
export interface DeliveryChangeStatus {
  requestId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  appointmentId?: string;
}

export interface IssueDeliveryQrReissueChallengeRequest {
  actor: VerifiedActor;
  orderId: string;
  expectedSessionId: string;
}
export interface DeliveryQrReissueChallenge {
  challengeId: string;
  expiresInSeconds: number;
  retryAfterSeconds: number;
  maskedEmail: string;
}
export interface ReissueDeliveryQrRequest extends IssueDeliveryQrReissueChallengeRequest {
  challengeId: string;
  otp: string;
  requestId: string;
}
export interface DeliveryQrReissueResponse {
  sessionId: string;
  expiresAt: string;
}

export interface GetCancellationProductionSnapshotRequest {
  orderId: string;
  /** C2: answer a pre-lock snapshot instead of failing when the order has no Production Lock. */
  allowPreLock?: boolean;
}
export interface StopOrderForCancellationRequest {
  orderId: string;
  requestId: string;
  /** Empty for a pre-lock stop. */
  finalConfirmationId: string;
  /** C2: the order is cancelled before the Production Lock. */
  preLock?: boolean;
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
  /** C2: the order has no Production Lock (lockId and finalConfirmationId are empty). */
  preLock?: boolean;
}
/** order-list-actions: an Operations milestone of one order (staff history). */
export interface OrderOperationsEvent {
  at: string;
  /** PRODUCTION_LOCKED | QC_PASSED | QC_FAILED | OUT_FOR_DELIVERY | DELIVERY_FAILED | DELIVERED | HANDED_OVER */
  type: string;
  actorRole?: string;
  detail?: string;
}

export interface ListOrderOperationsEventsRequest {
  orderId: string;
}

export interface ListOrderOperationsEventsResponse {
  events: OrderOperationsEvent[];
}

export interface FulfillmentServiceHandler {
  listOrderOperationsEvents(
    request: ListOrderOperationsEventsRequest,
  ): Promise<ListOrderOperationsEventsResponse>;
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
  listOrderOperationsEvents(
    request: ListOrderOperationsEventsRequest,
    metadata?: Metadata,
  ): Observable<ListOrderOperationsEventsResponse>;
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
export const DELIVERY_TRIP_SERVICE_NAME = 'DeliveryTripService';

export interface ListDeliveryTripsRequest {
  actor: VerifiedActor;
  from: string;
  to: string;
  /** Manager list only (at most 7 days): stop locations, road routes and the Store. */
  includeMap?: boolean;
  /** With includeMap, Manager only: also CLOSED trips dated within the last 30 days. */
  includeClosedMap?: boolean;
}

export interface SetDraftDeliveryTripRequest {
  actor: VerifiedActor;
  requestId: string;
  date: string;
  shipperId: string;
  capacity: number;
  expectedRevision?: number;
}

export interface DeliveryTripStopSummary {
  deliveryId: string;
  sequence: number;
  packageCode: string;
  sealCode: string;
  windowStart?: string;
  windowEnd?: string;
  estimatedArrivalAt?: string;
  etaUpdatedAt?: string;
  windowEmailStatus?: 'PENDING' | 'SENT' | 'FAILED';
  /** Latest customer answer to the D-1 delivery window, when one exists. */
  windowResponse?: DeliveryWindowResponse;
  /** Staff trip read only: whether REQUEUE_DELIVERY would accept this package. */
  requeueEligibility?: RequeueEligibility;
  /** GetOwnDeliveryDashboard only: the stop's delivery. */
  orderId?: string;
  attemptNo?: number;
  status?: string;
  /** GetOwnDeliveryDashboard only: the shipper scanned the package on this trip. */
  scanned?: boolean;
  /** GetOwnDeliveryDashboard only: the current delivery QR session is VERIFIED. */
  sessionVerified?: boolean;
  /** GetOwnDeliveryDashboard only: the delivery has a handover record. */
  hasHandoverRecord?: boolean;
  /** GetOwnDeliveryDashboard only: the Store received the package back on this trip. */
  returnReceipt?: OwnDeliveryReturnReceipt;
  /** SHIP-MAP, dashboard only: the pinned delivery point; absent once the trip is CLOSED. */
  location?: GeoPoint;
  /** D-GAP-01, dashboard only, PUBLISHED trips: may the shipper receive this package (STAFF_RECEIVE). */
  pickupEligibility?: ShipperEligibility;
  /** D-GAP-02: business order number from Commerce; absent when Commerce cannot answer. */
  orderNo?: string;
}

/**
 * D-S7/S8, GetOwnDeliveryDashboard only: counts over the trip's current (not removed) stops,
 * the same set CloseDeliveryTrip checks. A stop is delivered when its delivery is DELIVERED
 * with a handover record, returned when it is RETURNED_TO_STORE with a Store receipt bound to
 * this trip, and pending otherwise.
 */
export interface DeliveryTripReconciliation {
  deliveredCount: number;
  returnedReceivedCount: number;
  pendingCount: number;
  /** The trip is PUBLISHED or IN_PROGRESS, has stops and none is pending. */
  closeReady: boolean;
}

export const REQUEUE_INELIGIBLE_REASONS = [
  'TRIP_NOT_CLOSED',
  'DELIVERY_NOT_RETURNED_TO_STORE',
  'OPERATIONAL_RETURN_NOT_RECORDED',
  'STORE_RECEIPT_NOT_RECORDED',
  'STORE_RECEIPT_BEFORE_OPERATIONAL_RETURN',
  'HANDOVER_BLOCKED',
] as const;

export interface RequeueEligibility {
  eligible: boolean;
  /** Stable code from REQUEUE_INELIGIBLE_REASONS when not eligible. */
  reason?: (typeof REQUEUE_INELIGIBLE_REASONS)[number];
  operationalReturnAt?: string;
  storeReceivedAt?: string;
  /** Same-day requeue is no longer possible; the customer must choose a new date. */
  requiresNewDate: boolean;
}

export interface DeliveryTripSummary {
  tripId: string;
  date: string;
  shipperId: string;
  capacity: number;
  status: string;
  revision: number;
  stops?: readonly DeliveryTripStopSummary[];
  preview?: DeliveryTripPreview;
  incidents?: readonly DeliveryTripIncident[];
  /** SHIP-MAP, dashboard only: open trips; absent when OSRM cannot answer. */
  routeGeometry?: TripRouteGeometry;
  /** D-GAP-01, dashboard only, PUBLISHED trips: may the shipper start the trip (START_TRIP). */
  startTripEligibility?: ShipperEligibility;
  /** DEL-BE-04, shipper dashboard only: trip date at ROUTE_DEPARTURE_TIME (Vietnam time). */
  plannedDepartureAt?: string;
  publishedAt?: string;
  startedAt?: string;
  closedAt?: string;
  /** ActOnOwnDeliveryTrip only: when the requestId was first applied (a retry keeps it). */
  appliedAt?: string;
  /** D-OPEN, shipper reads only: a PUBLISHED or IN_PROGRESS trip dated before today (Vietnam). */
  overdue?: boolean;
  /** D-S7/S8, GetOwnDeliveryDashboard only. */
  reconciliation?: DeliveryTripReconciliation;
}

export interface DeliveryTripIncident {
  incidentId: string;
  type: string;
  deliveryId?: string;
  reason?: string;
  reportedAt: string;
  evidenceUrl?: string;
  issueCode?: string;
  recoveryId?: string;
  productionExceptionIds?: readonly string[];
  ringItemIds?: readonly string[];
  /** DEL-BE-02: OPEN | RETURN_DECIDED | RETURNED | CLEARED. */
  status?: DeliveryIncidentStatus;
  /** DEL-BE-02: absent when there is nothing the shipper must do or no decision exists. */
  nextAction?: DeliveryIncidentNextAction;
  /** DEL-BE-02: when the Manager decided the operational return. */
  decidedAt?: string;
  /** DEL-BE-02: when the Store received every affected package, or the exception was cleared. */
  resolvedAt?: string;
  /** DEL-BE-02: deliveries of this trip the decision sends back to the Store. */
  affectedDeliveryIds?: readonly string[];
  /** DEL-BE-02: affected deliveries the Store has not received back yet. */
  pendingReturnDeliveryIds?: readonly string[];
}

export const DELIVERY_INCIDENT_STATUSES = [
  'OPEN',
  'RETURN_DECIDED',
  'RETURNED',
  'CLEARED',
] as const;
export type DeliveryIncidentStatus =
  (typeof DELIVERY_INCIDENT_STATUSES)[number];

export const DELIVERY_INCIDENT_NEXT_ACTIONS = [
  'WAIT_FOR_OPERATIONS',
  'RETURN_TO_STORE',
] as const;
export type DeliveryIncidentNextAction =
  (typeof DELIVERY_INCIDENT_NEXT_ACTIONS)[number];

export const UNPLANNED_DELIVERY_REASONS = [
  'CAPACITY',
  'TIME_WINDOW',
  'NO_ROUTE',
  'MISSING_PIN',
] as const;
export type UnplannedDeliveryReason =
  (typeof UNPLANNED_DELIVERY_REASONS)[number];

export interface DeliveryTripPreview {
  status: 'AVAILABLE' | 'UNAVAILABLE';
  stops: { orderId: string; sequence: number; estimatedArrivalAt: string }[];
  /** Kept for compatibility; same orders as `unplanned`. */
  unplannedOrderIds: string[];
  unplanned?: { orderId: string; reason: UnplannedDeliveryReason }[];
  computedAt?: string;
}

export interface ListDeliveryTripsResponse {
  trips?: readonly DeliveryTripSummary[];
  /** includeMap only; absent when the Store is not configured. */
  store?: ShipperStore;
}

export interface GetOwnDeliveryDashboardRequest {
  actor: VerifiedActor;
  from: string;
  to: string;
  status?: 'ASSIGNED';
}

/** D-R3: the signed-in shipper's own trips of the last 30 days (Vietnam dates). */
export interface ListOwnDeliveryHistoryRequest {
  actor: VerifiedActor;
  /** YYYY-MM-DD, default today - 30 days; not earlier than that. */
  from?: string;
  /** YYYY-MM-DD, default today; not later than today. */
  to?: string;
  page: number;
  limit: number;
}

export interface OwnDeliveryHistoryStop {
  deliveryId: string;
  orderId: string;
  attemptNo: number;
  sequence: number;
  packageCode: string;
  /** The stop left the trip after it was published (requeue or cancellation). */
  removed: boolean;
  removedAt?: string;
  /** Current delivery status; absent for a removed stop. */
  status?: string;
  /** Absent for a removed stop. */
  failureReason?: string;
  returnReceipt?: OwnDeliveryReturnReceipt;
  /** D-PRIV: history never carries recipient name, phone or detailed address. */
  area: OwnDeliveryArea;
  /** D-GAP-02: business order number (not personal data); absent when Commerce cannot answer. */
  orderNo?: string;
  /** DEL-BE-03: when this attempt was handed over; absent for a removed stop. */
  handedOverAt?: string;
  /** DEL-BE-03: the handover record (receipt) id; absent for a removed stop. */
  handoverRecordId?: string;
  /** DEL-BE-03: when this attempt failed; absent for a removed stop. */
  failedAt?: string;
}

export interface OwnDeliveryHistoryTrip {
  tripId: string;
  date: string;
  status: string;
  publishedAt?: string;
  startedAt?: string;
  closedAt?: string;
  cancelledAt?: string;
  stops?: readonly OwnDeliveryHistoryStop[];
}

export interface ListOwnDeliveryHistoryResponse {
  trips?: readonly OwnDeliveryHistoryTrip[];
  total: number;
  from: string;
  to: string;
}

/** Trips (never DRAFT) and own deliveries read in one database snapshot taken at `asOf`. */
export interface OwnDeliveryDashboard {
  deliveries?: readonly AssignedDelivery[];
  trips?: readonly DeliveryTripSummary[];
  asOf: string;
  /** SHIP-MAP: absent when the Store is not configured. */
  store?: ShipperStore;
}

/** D-GAP-01: why a shipper action is blocked right now (a hint; the write checks again). */
export const SHIPPER_ELIGIBILITY_REASONS = [
  'NOT_RELEASED',
  'DELIVERY_NOT_READY',
  'ALREADY_RECEIVED',
  'NOT_TRIP_DATE',
  'EMPTY_MANIFEST',
  'PACKAGES_NOT_RECEIVED',
  'DISPATCH_EXCEPTION_OPEN',
  'HANDOVER_RECOVERY_OPEN',
  // DEL-BE-01: VERIFY_RECIPIENT and COMPLETE_DELIVERY.
  'TRIP_NOT_IN_PROGRESS',
  'NOT_OUT_FOR_DELIVERY',
  'ALREADY_HANDED_OVER',
  'APPOINTMENT_NOT_VALID',
  'REDELIVERY_FEE_UNPAID',
  'QR_SESSION_UNAVAILABLE',
  'QR_SESSION_EXPIRED',
  'QR_ALREADY_VERIFIED',
  'QR_VERIFICATION_REQUIRED',
  'QR_VERIFICATION_EXPIRED',
  'ORDER_NOT_READY',
  'ORDER_STATUS_UNKNOWN',
] as const;
export type ShipperEligibilityReason =
  (typeof SHIPPER_ELIGIBILITY_REASONS)[number];

export const SHIPPER_ELIGIBILITY_STATES = [
  'ALLOWED',
  'BLOCKED',
  'UNKNOWN',
] as const;

export interface ShipperEligibility {
  /** UNKNOWN (DEL-BE-01 only): Commerce could not be read; never treat as ALLOWED. */
  state: (typeof SHIPPER_ELIGIBILITY_STATES)[number];
  reasons: ShipperEligibilityReason[];
}

/** SHIP-MAP: the single Store shippers start from and return to. */
export interface ShipperStore {
  name: string;
  address: string;
  phone?: string;
  latitude: number;
  longitude: number;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/** OSRM road route Store -> stops in sequence -> Store, Google encoded polyline (precision 5). */
export interface TripRouteGeometry {
  polyline: string;
  distanceMeters: number;
  durationSeconds: number;
  /** DEL-BE-06: false when some current stop has no pinned point (the route skips it). */
  complete?: boolean;
  /** DEL-BE-06: current stops the route does not pass through. */
  missingStopCount?: number;
}

export interface GetDeliveryDispatchManifestRequest {
  actor: VerifiedActor;
  tripId: string;
}
export interface DispatchManifestRingItem {
  ringItemId: string;
  itemNo: number;
  templateName?: string;
  materialName?: string;
  targetSize?: number;
}
export interface DispatchManifestStop {
  deliveryId: string;
  sequence: number;
  packageCode: string;
  sealCode: string;
  status: string;
  ringItems: DispatchManifestRingItem[];
}
export interface DeliveryDispatchManifest {
  tripId: string;
  status: string;
  date: string;
  stops: DispatchManifestStop[];
}

export interface DeliveryTripServiceClient {
  previewIncidentResolution(
    request: PreviewIncidentResolutionRequest,
    metadata?: Metadata,
  ): Observable<IncidentResolutionPreview>;
  getDeliveryDispatchManifest(
    request: GetDeliveryDispatchManifestRequest,
    metadata?: Metadata,
  ): Observable<DeliveryDispatchManifest>;
  actOnManagedDeliveryTrip(
    request: ActOnManagedDeliveryTripRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripSummary>;
  cancelDeliveryTrip(
    request: DeliveryTripRevisionRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripSummary>;
  reassignDeliveryTripShipper(
    request: ReassignDeliveryTripShipperRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripSummary>;
  closeDeliveryTrip(
    request: DeliveryTripRevisionRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripSummary>;
  actOnOwnDeliveryTrip(
    request: ActOnOwnDeliveryTripRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripSummary>;
  publishDeliveryTrip(
    request: DeliveryTripRevisionRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripSummary>;
  setDeliveryTripManifest(
    request: SetDeliveryTripManifestRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripSummary>;
  listDeliveryTrips(
    request: ListDeliveryTripsRequest,
    metadata?: Metadata,
  ): Observable<ListDeliveryTripsResponse>;
  listOwnDeliveryTrips(
    request: ListDeliveryTripsRequest,
    metadata?: Metadata,
  ): Observable<ListDeliveryTripsResponse>;
  getOwnDeliveryDashboard(
    request: GetOwnDeliveryDashboardRequest,
    metadata?: Metadata,
  ): Observable<OwnDeliveryDashboard>;
  listOwnDeliveryHistory(
    request: ListOwnDeliveryHistoryRequest,
    metadata?: Metadata,
  ): Observable<ListOwnDeliveryHistoryResponse>;
  setDraftDeliveryTrip(
    request: SetDraftDeliveryTripRequest,
    metadata?: Metadata,
  ): Observable<DeliveryTripSummary>;
}

export interface DeliveryTripRevisionRequest {
  actor: VerifiedActor;
  tripId: string;
  requestId: string;
  expectedRevision: number;
  reason?: string;
}
/** Give a trip to another eligible courier (DRAFT, or PUBLISHED before any package left the Store). */
export interface ReassignDeliveryTripShipperRequest {
  actor: VerifiedActor;
  tripId: string;
  requestId: string;
  expectedRevision: number;
  shipperId: string;
  reason?: string;
}

export const MANAGED_DELIVERY_TRIP_ACTIONS = [
  'SEND_DELIVERY_WINDOW',
  'RESOLVE_INCIDENT',
  'REQUEUE_DELIVERY',
  'REFRESH_ETA',
] as const;

export interface ActOnManagedDeliveryTripRequest extends DeliveryTripRevisionRequest {
  action: (typeof MANAGED_DELIVERY_TRIP_ACTIONS)[number];
  deliveryId?: string;
  incidentId?: string;
  chooseNewDate?: boolean;
  /** RESOLVE_INCIDENT only: scopeToken of the reviewed resolution preview. */
  expectedScopeToken?: string;
}

export interface PreviewIncidentResolutionRequest {
  actor: VerifiedActor;
  tripId: string;
  incidentId: string;
}

export interface IncidentResolutionDelivery {
  deliveryId: string;
  orderId: string;
  status: string;
  action: 'RETURN_TO_STORE';
}

export interface IncidentResolutionQrSession {
  sessionId: string;
  deliveryId: string;
  status: string;
}

export interface IncidentResolutionPreview {
  tripId: string;
  incidentId: string;
  deliveries: IncidentResolutionDelivery[];
  revokedQrSessions: IncidentResolutionQrSession[];
  scopeToken: string;
}

export const DELIVERY_DISPATCH_ISSUES = [
  'MISSING_PACKAGE',
  'WRONG_PACKAGE',
  'SEAL_MISMATCH',
  'PACKAGE_DAMAGE',
  'RING_MISSING',
  'RING_DAMAGED',
] as const;

export const DELIVERY_CUSTODY_ACTIONS = [
  'STORE_RELEASE',
  'STAFF_RECEIVE',
  'STORE_RETURN_RECEIVE',
  'REPORT_DISPATCH_EXCEPTION',
] as const;
export const DELIVERY_PACKAGE_CONDITIONS = ['INTACT', 'DAMAGED'] as const;
export interface RecordDeliveryCustodyRequest {
  actor: VerifiedActor;
  deliveryId: string;
  requestId: string;
  expectedRevision: number;
  action: (typeof DELIVERY_CUSTODY_ACTIONS)[number];
  packageCode: string;
  sealCode: string;
  condition: (typeof DELIVERY_PACKAGE_CONDITIONS)[number];
  issueCode?: (typeof DELIVERY_DISPATCH_ISSUES)[number];
  ringItemIds?: readonly string[];
  note?: string;
  evidenceBytes?: Uint8Array;
  evidenceContentType?: string;
  reporterScope?: 'STORE' | 'SHIPPER';
}

export interface VerifyDeliveryRecipientRequest {
  actor: VerifiedActor;
  deliveryId: string;
  requestId: string;
  qrCode: string;
}

export interface CompleteDeliveryRequest {
  actor: VerifiedActor;
  deliveryId: string;
  sessionId: string;
  requestId: string;
  actualRecipientName?: string;
  actualRecipientRelation?: string;
}

export interface CompleteDeliveryResponse {
  handoverRecordId: string;
  orderStatus: string;
  benefitActivationStatus: string;
}

export const DELIVERY_FAILURE_REASONS = [
  'RECIPIENT_ABSENT',
  'RECIPIENT_REFUSED',
  'RECIPIENT_UNREACHABLE',
  'QR_NOT_VERIFIED',
  'PACKAGE_DAMAGED',
  'SYSTEM_UNAVAILABLE',
] as const;

export interface ReportDeliveryFailedRequest {
  actor: VerifiedActor;
  deliveryId: string;
  requestId: string;
  reasonCode: (typeof DELIVERY_FAILURE_REASONS)[number];
  note?: string;
}

export interface ReportDeliveryFailedResponse {
  deliveryId: string;
  status: string;
  attemptNo: number;
}

export interface PrepareRedeliveryRequest {
  actor: VerifiedActor;
  deliveryId: string;
  requestId: string;
  customerAtFault: boolean;
  reason: string;
  /**
   * B10: required when the failure reason is SYSTEM_UNAVAILABLE or PACKAGE_DAMAGED, absent
   * otherwise. true confirms the MEMORA fault (not counted, no fee); false rejects it.
   */
  confirmMemoraFault?: boolean;
}
export interface PrepareRedeliveryResponse {
  deliveryId: string;
  status: string;
  attemptNo: number;
  amountDue: number;
  /** B10: no redelivery opened; the order goes to Store pickup (deliveryId is the returned attempt). */
  pickupFallback?: boolean;
}
export interface GetRedeliveryPaymentContextRequest {
  orderId: string;
  deliveryId: string;
}
export interface GetRedeliveryPaymentContextResponse {
  amountDue: number;
}

export interface DeliveryPickupFallbackRequest {
  orderId: string;
  deliveryId: string;
}
export interface DeliveryPickupFallbackProof {
  ready: boolean;
}
export interface DeliveryCustodyResponse {
  deliveryId: string;
  status: string;
  recordedAt: string;
  exceptionId?: string;
  recoveryId?: string;
  productionExceptionIds?: readonly string[];
}
export const SHIPPER_TRIP_ACTIONS = [
  'START_TRIP',
  'REPORT_INCIDENT',
  'REPORT_DELAY',
] as const;
export interface ActOnOwnDeliveryTripRequest {
  actor: VerifiedActor;
  tripId: string;
  requestId: string;
  expectedRevision: number;
  action: (typeof SHIPPER_TRIP_ACTIONS)[number];
  reason?: string;
  delayMinutes?: number;
}

export interface SetDeliveryTripManifestRequest {
  actor: VerifiedActor;
  tripId: string;
  requestId: string;
  expectedRevision: number;
  stops?: readonly DeliveryManifestStopInput[];
  automatic?: boolean;
}

export interface DeliveryManifestStopInput {
  deliveryId: string;
  packageCode?: string;
  sealCode?: string;
}

export interface DeliveryManifestStop {
  deliveryId: string;
  packageCode: string;
  sealCode: string;
}

export interface DeliveryWard {
  readonly code: string;
  readonly name: string;
  readonly nameWithType: string;
  readonly type: string;
}

export type ListDeliveryWardsRequest = Record<string, never>;

export interface ListDeliveryWardsResponse {
  readonly provinceCode: string;
  readonly province: string;
  readonly version: string;
  readonly attribution: string;
  readonly wards: readonly DeliveryWard[];
}

export interface SuggestDeliveryAddressesRequest {
  readonly text: string;
  readonly wardCode?: string;
}

export interface DeliveryAddressSuggestion {
  readonly refId: string;
  readonly display: string;
  readonly name: string;
  readonly wardCode?: string;
  readonly ward?: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly oldDisplay?: string;
}

export interface SuggestDeliveryAddressesResponse {
  readonly items: readonly DeliveryAddressSuggestion[];
}

export interface GetDeliveryPlaceRequest {
  readonly refId: string;
}

/**
 * OUTSIDE_PROVINCE: the address is not in Ho Chi Minh City.
 * ROUTING_UNAVAILABLE: the address was found but the service area could not be checked.
 */
export type DeliveryOutOfAreaReason =
  'OFF_ROAD' | 'TOO_FAR' | 'OUTSIDE_PROVINCE' | 'ROUTING_UNAVAILABLE';

export interface DeliveryPlaceResponse {
  readonly display: string;
  readonly houseNumber?: string;
  readonly street?: string;
  readonly wardCode?: string;
  readonly ward?: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly inServiceArea: boolean;
  readonly outOfAreaReason?: DeliveryOutOfAreaReason;
  readonly roadDistanceKm?: number;
  readonly snapDistanceMeters?: number;
}

export interface ReverseDeliveryAddressRequest {
  readonly latitude: number;
  readonly longitude: number;
}

export interface ReverseDeliveryAddressResponse {
  readonly display: string;
  readonly name: string;
  readonly wardCode?: string;
  readonly ward?: string;
  readonly provinceCode: string;
  readonly province: string;
  readonly oldDisplay?: string;
  readonly inServiceArea: boolean;
  readonly outOfAreaReason?: DeliveryOutOfAreaReason;
  readonly roadDistanceKm?: number;
  readonly snapDistanceMeters?: number;
}

export interface DeliveryAreaServiceHandler {
  listDeliveryWards(
    request: ListDeliveryWardsRequest,
  ): Promise<ListDeliveryWardsResponse>;
  suggestDeliveryAddresses(
    request: SuggestDeliveryAddressesRequest,
  ): Promise<SuggestDeliveryAddressesResponse>;
  getDeliveryPlace(
    request: GetDeliveryPlaceRequest,
  ): Promise<DeliveryPlaceResponse>;
  reverseDeliveryAddress(
    request: ReverseDeliveryAddressRequest,
  ): Promise<ReverseDeliveryAddressResponse>;
}

export interface DeliveryAreaServiceClient {
  listDeliveryWards(
    request: ListDeliveryWardsRequest,
    metadata?: Metadata,
  ): Observable<ListDeliveryWardsResponse>;
  suggestDeliveryAddresses(
    request: SuggestDeliveryAddressesRequest,
    metadata?: Metadata,
  ): Observable<SuggestDeliveryAddressesResponse>;
  getDeliveryPlace(
    request: GetDeliveryPlaceRequest,
    metadata?: Metadata,
  ): Observable<DeliveryPlaceResponse>;
  reverseDeliveryAddress(
    request: ReverseDeliveryAddressRequest,
    metadata?: Metadata,
  ): Observable<ReverseDeliveryAddressResponse>;
}

/**
 * B5: 409 messages of UnscheduleDelivery.
 * - DELIVERY_NOT_SCHEDULED: the order has no valid home-delivery booking to remove (never booked,
 *   released, completed, already unscheduled, or the order is being cancelled).
 * - DELIVERY_TRIP_RELEASED: the order's delivery is on a trip that was published or started, or its
 *   parcel already left the Store release workflow (use the incident flow instead).
 * - DELIVERY_UNSCHEDULE_REQUEST_CONFLICT: the requestId was used with other data.
 */
export const DELIVERY_UNSCHEDULE_ERRORS = {
  NOT_SCHEDULED: 'DELIVERY_NOT_SCHEDULED',
  TRIP_RELEASED: 'DELIVERY_TRIP_RELEASED',
  REQUEST_CONFLICT: 'DELIVERY_UNSCHEDULE_REQUEST_CONFLICT',
} as const;

/** B5: appointment status of a booking the Store removed. */
export const APPOINTMENT_CANCELLED_BY_STORE = 'CANCELLED_BY_STORE';

export interface UnscheduleDeliveryRequest {
  readonly actor: VerifiedActor;
  /** The order whose current home-delivery booking is removed (a delivery row is not required). */
  readonly orderId: string;
  /** Idempotency key: a repeat with the same order, reason and Manager returns the first result. */
  readonly requestId: string;
  /** Required, at most 1000 characters. */
  readonly reason: string;
  /** Optional guard: the booking the Manager saw; a different current one is 409 APPOINTMENT_CHANGED:<currentId>. */
  readonly expectedAppointmentId?: string;
}

export interface UnscheduleDeliveryResponse {
  /** The order's open delivery attempt, when one existed (it waits for a new date). */
  readonly deliveryId?: string;
  readonly orderId: string;
  readonly appointmentId: string;
  /** CANCELLED_BY_STORE. */
  readonly appointmentStatus: string;
  /** YYYY-MM-DD of the removed booking. */
  readonly scheduledDate: string;
  /** The DRAFT trip the delivery was removed from, when it was on one. */
  readonly tripId?: string;
  readonly unscheduledAt: string;
}

/** B11: 404 when the order has no flagged 30-day case. */
export const UNBOOKED_DELIVERY_CASE_NOT_FOUND =
  'UNBOOKED_DELIVERY_CASE_NOT_FOUND';
/** B11: 409 when the note requestId was used with other data. */
export const UNBOOKED_DELIVERY_NOTE_CONFLICT =
  'UNBOOKED_DELIVERY_NOTE_CONFLICT';

export interface ListUnbookedOverdueDeliveriesRequest {
  readonly actor: VerifiedActor;
  readonly page: number;
  readonly limit: number;
}

export interface UnbookedDeliveryLastBooking {
  readonly appointmentId: string;
  readonly date: string;
  readonly status: string;
  readonly bookedAt: string;
}

export interface UnbookedOverdueDelivery {
  readonly orderId: string;
  /** When the "QC passed, please book" email was sent. */
  readonly startedAt: string;
  readonly accumulatedSeconds: number;
  /** Whole days without a valid booking up to now. */
  readonly accumulatedDays: number;
  readonly running: boolean;
  /** VALID_BOOKING or STORE_UNSCHEDULED while paused. */
  readonly pausedReason?: string;
  readonly escalatedAt: string;
  readonly managerNote?: string;
  readonly managerNoteAt?: string;
  readonly managerNoteByUserId?: string;
  readonly lastBooking?: UnbookedDeliveryLastBooking;
}

export interface ListUnbookedOverdueDeliveriesResponse {
  readonly items: readonly UnbookedOverdueDelivery[];
  readonly total: number;
}

export interface RecordUnbookedOverdueNoteRequest {
  readonly actor: VerifiedActor;
  readonly orderId: string;
  /** Idempotency key: a repeat with the same note and Manager returns the case. */
  readonly requestId: string;
  /** 1 to 1000 characters. */
  readonly note: string;
}

export interface UnbookedDeliveryServiceHandler {
  listUnbookedOverdueDeliveries(
    request: ListUnbookedOverdueDeliveriesRequest,
  ): Promise<ListUnbookedOverdueDeliveriesResponse>;
  recordUnbookedOverdueNote(
    request: RecordUnbookedOverdueNoteRequest,
  ): Promise<UnbookedOverdueDelivery>;
}

export interface UnbookedDeliveryServiceClient {
  listUnbookedOverdueDeliveries(
    request: ListUnbookedOverdueDeliveriesRequest,
    metadata?: Metadata,
  ): Observable<ListUnbookedOverdueDeliveriesResponse>;
  recordUnbookedOverdueNote(
    request: RecordUnbookedOverdueNoteRequest,
    metadata?: Metadata,
  ): Observable<UnbookedOverdueDelivery>;
}
