// Contract gRPC của Commerce Ordering, khớp proto/commerce/v1/ordering.proto.

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';
import type { DeliveryPickupFallbackRequest } from '../operations/fulfillment.grpc';
import type { ReplacementCertificate } from './inventory.grpc';

export const COMMERCE_ORDERING_SERVICE_NAME = 'OrderingService';

/** B1: why Operations switched a home delivery to Store pickup (orders.fulfillment_mode_change_reason). */
export const DELIVERY_PICKUP_FALLBACK_REASONS = [
  'DELIVERY_ATTEMPTS_EXHAUSTED',
  'DELIVERY_DECLINES_EXHAUSTED',
] as const;
export type DeliveryPickupFallbackReason =
  (typeof DELIVERY_PICKUP_FALLBACK_REASONS)[number];

/** SwitchReturnedDeliveryToPickup request. A missing reason (older Operations) means DELIVERY_ATTEMPTS_EXHAUSTED. */
export interface SwitchReturnedDeliveryToPickupRequest extends DeliveryPickupFallbackRequest {
  reason?: DeliveryPickupFallbackReason;
}

/** B1: the order was a home delivery that Operations switched to Store pickup. Absent when never switched. */
export interface FulfillmentModeChange {
  originalMode: string;
  changedAt: string;
  reason: DeliveryPickupFallbackReason;
}

export interface GetOrderProductionContextRequest {
  orderId: string;
}

export interface ProductionOrderRing {
  ringItemId: string;
  ringItemVersionId: string;
  ringTemplateId: string;
  templateVariantId: string;
  standardSize: number;
  targetSize: number;
  gemstones?: ProductionOrderGemstone[];
  materialId?: string;
  personalizationPackage?: string;
  maxResizeUp?: number;
  maxResizeDown?: number;
  /** Display names for staff screens (dispatch manifest); not used for production rules. */
  templateName?: string;
  materialName?: string;
  /** J-BE-03: public CDN URL of the template's primary catalog image (reference only). */
  templateImageUrl?: string;
}

export interface ProductionOrderGemstone {
  gemstoneOptionId: string;
  certifiedGemstoneId?: string;
  quantity: number;
}

export interface GetOrderProductionContextResponse {
  status: string;
  finalConfirmationId: string;
  finalQuoteId: string;
  items: ProductionOrderRing[];
  /** Display order number for staff production screens; not used for production rules. */
  orderNumber?: string;
}

export interface MarkOrderProductionStartedRequest {
  orderId: string;
  workOrderId: string;
}

/** D-GAP-02, internal (Operations): up to 200 order ids. */
export interface GetOrderNumbersRequest {
  orderIds: string[];
}

export interface OrderNumber {
  orderId: string;
  orderNo: string;
}

/** Unknown ids are left out. */
export interface GetOrderNumbersResponse {
  items?: OrderNumber[];
}

export interface GetPickupOrderContextRequest {
  orderId: string;
}

export interface CheckDeliveryPaymentCutoffRequest {
  orderId: string;
  cutoffAt: string;
  deliveryId?: string;
}

export interface CheckDeliveryPaymentCutoffResponse {
  outcome:
    'PAID_IN_TIME' | 'UNPAID_AT_CUTOFF' | 'UNVERIFIED' | 'ORDER_UNAVAILABLE';
}

export interface OrderDeliveryAddress {
  readonly street: string;
  readonly city: string;
  readonly ward?: string;
  readonly district?: string;
  readonly wardCode?: string;
}

export interface GetOrderDeliveryContextRequest {
  readonly actor: VerifiedActor;
  readonly orderId: string;
}

export interface GetOrderDeliveryContextResponse {
  readonly orderId: string;
  readonly finalConfirmationId: string;
  readonly recipientName: string;
  readonly recipientPhone: string;
  readonly address: OrderDeliveryAddress;
}
export interface PickupOrderRingVersion {
  ringItemId: string;
  ringItemVersionId: string;
  readonly saleCertificateNos?: string[];
  memoryEligible?: boolean;
}
export interface GetPickupOrderContextResponse {
  orderId: string;
  status: string;
  fulfillmentMode: string;
  ownerIdentityId: string;
  recipientName?: string;
  finalConfirmationId?: string;
  items?: PickupOrderRingVersion[];
  finalPaymentSatisfied: boolean;
  invoiceIssued: boolean;
  allNone: boolean;
  pickupBlocked?: boolean;
  recipientEmail?: string;
  orderNumber: string;
  invoiceNumber?: string;
  deliveryAddress?: OrderDeliveryAddress;
  recipientPhone?: string;
  /** B1: the recorded switch from home delivery to Store pickup; absent when never switched. */
  fulfillmentModeChange?: FulfillmentModeChange;
}
export interface GetSoldRingEntitlementContextRequest {
  readonly orderId?: string;
  readonly ringItemId?: string;
}
export interface SoldMaintenancePlan {
  readonly quoteItemId: string;
  readonly ringItemId: string;
  readonly planCode: string;
  readonly planName: string;
  readonly policyVersion: string;
  readonly coveredServices?: readonly string[];
  readonly excludedServices?: readonly string[];
  readonly maxCompletedBenefits: number;
  readonly periodMonths: number;
  readonly durationMonths?: number;
}
export interface GetSoldRingEntitlementContextResponse {
  readonly orderId: string;
  readonly finalConfirmationId: string;
  readonly handedOverAt: string;
  readonly items: readonly PickupOrderRingVersion[];
  readonly plans?: readonly SoldMaintenancePlan[];
}

export interface BeginHandoverRecoveryRequest {
  orderId: string;
  finalConfirmationId: string;
  recoveryId: string;
}

export interface MarkOrderReadyForHandoverRequest {
  orderId: string;
  finalConfirmationId: string;
  recoveryId?: string;
}
export interface CompleteOrderAfterHandoverRequest {
  orderId: string;
  ringItemId: string;
  handoverId: string;
}
export interface OrderHandoverTransitionResponse {
  orderId: string;
  status: string;
  recoveryId?: string;
}
export const COMMERCE_RING_ITEM_REVIEW_SERVICE_NAME = 'RingItemReviewService';

export enum RingItemReviewTransition {
  UNSPECIFIED = 0,
  MARK_READY_FOR_REVIEW = 1,
  SUBMIT_FOR_REVIEW = 2,
  APPROVE_REVIEW = 3,
  RETURN_TO_DRAFT = 4,
  REQUEST_CHANGES = 5,
  /** SUBMITTED -> IN_REVIEW (V1/V2 2026-12-07). */
  START_REVIEW = 6,
}

/** V1/V2 (2026-12-07): how a ring item version came to exist. */
export const RING_ITEM_REVISION_KINDS = [
  'INITIAL',
  'CUSTOMER_EDIT',
  'MANAGER_REQUESTED',
] as const;
export type RingItemRevisionKind = (typeof RING_ITEM_REVISION_KINDS)[number];

export interface RingItemDesignEditState {
  customerEditQuota: number;
  customerEditUsed: number;
  canOpenCustomerEdit: boolean;
  canOpenRequestedRevision: boolean;
  canDiscardDraft: boolean;
  canConfirm: boolean;
  openDraftVersionId?: string;
  confirmedAt?: string;
  locked: boolean;
}

export interface OpenRingItemDesignDraftRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  expectedVersionId: string;
}

export interface DiscardRingItemDesignDraftRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  expectedDraftVersionId: string;
}

export interface ConfirmRingItemDesignRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  expectedVersionId: string;
}

export interface ConfirmRingItemDesignResponse {
  ringItemId: string;
  ringItemVersionId: string;
  confirmedAt: string;
  changed: boolean;
}

export interface ApplyRingItemReviewTransitionRequest {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly transition: RingItemReviewTransition;
}

export interface ApplyRingItemReviewTransitionResponse {
  readonly ringItemVersionId: string;
  readonly status: string;
}

export interface CommerceRingItemReviewServiceClient {
  applyRingItemReviewTransition(
    request: ApplyRingItemReviewTransitionRequest,
    metadata?: Metadata,
  ): Observable<ApplyRingItemReviewTransitionResponse>;
}

export interface OrderPreP1Acknowledgement {
  noticeVersion: string;
  privacyNoticeAcknowledged: boolean;
  p1NonrefundAcknowledged: boolean;
}

export interface CreateOrderRequest {
  actor: VerifiedActor;
  selectedDraftIds: string[];
  fulfillmentMode: string;
  recipientName: string;
  recipientPhone: string;
  recipientEmail: string;
  deliveryAddressJson: string;
  sourcePlanMode?: string;
  preP1Acknowledgement?: OrderPreP1Acknowledgement;
  checkoutGuestSessionId?: string;
  requestId?: string;
  expectedDrafts?: ExpectedOrderDraft[];
  /** All-NONE only: issue and confirm the Final Quote at checkout. */
  confirmFinalQuote?: boolean;
  /**
   * Required for every order (validate-checkout finalTotal): the total the customer saw.
   * Optional on the wire for presence; the service rejects a missing value.
   */
  expectedTotal?: number;
}

export interface ExpectedOrderDraft {
  draftId: string;
  updatedAt: string;
}

export interface CreateOrderResponse {
  orderId: string;
  orderNo: string;
  status: string;
  sourcePlanMode: string;
  itemsCount: number;
  totalAmount: number;
  depositAmount: number;
  currency: string;
  createdAt: string;
  items?: RingItemSummary[];
  finalQuoteId?: string;
  finalConfirmationId?: string;
  /** CONFIRMED or PENDING_MANAGER; absent unless confirmFinalQuote applied. */
  finalQuoteStatus?: string;
  finalQuoteReason?: string;
  /** All-NONE confirmed at checkout: the P1 (30%) step the customer pays next. */
  nextPayment?: OrderNextPayment;
}

export interface ListOrdersRequest {
  actor: VerifiedActor;
  page?: number;
  limit?: number;
  status?: string;
}

/**
 * Plan iam-guest-order-sync. `guestCustomerIdentityId` comes only from IAM
 * GetMyGuestOrderSync for the caller's verified access credential.
 */
export interface ListGuestIdentityOrdersRequest {
  actor: VerifiedActor;
  guestCustomerIdentityId: string;
  page?: number;
  limit?: number;
}

export interface OrderSummaryItem {
  id: string;
  orderNo: string;
  status: string;
  sourcePlanMode: string;
  itemsCount: number;
  totalAmount: number;
  currency: string;
  recipientName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListOrdersResponse {
  items: OrderSummaryItem[];
  total: number;
  page: number;
  limit: number;
}

export interface GetOrderByIdRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface OrderQuoteSummary {
  quoteId: string;
  quoteNo: string;
  quoteType: string;
  subtotalAmount: number;
  deliveryAmount: number;
  adjustmentAmount: number;
  totalAmount: number;
  currency: string;
  status: string;
}

export type FinalQuoteRingItemBlockerCode =
  | 'NO_CURRENT_VERSION'
  | 'UNSUPPORTED_PERSONALIZATION_PACKAGE'
  | 'VERSION_STATUS_NOT_READY'
  | 'DESIGN_NOT_MANAGER_APPROVED'
  | 'AWAITING_CUSTOMER_CONFIRMATION';

export interface RingItemCurrentVersion {
  id: string;
  versionNo: number;
  status: string;
  revisionKind: string;
  submittedAt?: string;
  customerConfirmedAt?: string;
}

export interface RingItemSummary {
  id: string;
  itemNo: number;
  sourceRingDesignDraftId: string;
  currentVersionId: string;
  versionNo: number;
  templateVariantId: string;
  templateCode: string;
  templateName: string;
  materialName: string;
  targetSize: number;
  personalizationPackage: string;
  memoryEnabled: boolean;
  /** Staff order detail only. */
  currentVersion?: RingItemCurrentVersion;
  /** Staff order detail only; unset when the ring item satisfies the Final Quote gate. */
  finalQuoteBlocker?: FinalQuoteRingItemBlockerCode;
}

export interface OrderNextPayment {
  stage: string;
  amountDue: number;
  paidAmount: number;
  orderTotal: number;
  currency: string;
  canPay: boolean;
  expiresAt?: string;
  pendingAttempt?: {
    transactionId: string;
    expiresAt?: string;
  };
}

/** Customer-safe reason why a paid order has no Production Lock yet. */
export interface OrderProductionWait {
  state: 'WAITING_LOCK' | 'RETRYING' | 'NEEDS_STORE_ACTION';
  reasonCode:
    | 'PRODUCTION_SCHEDULING'
    | 'AWAITING_MATERIALS'
    | 'SYSTEM_RETRY'
    | 'STORE_REVIEW';
}

export interface GetOrderByIdResponse {
  cancellationRequest?: OrderCancellationSummary;
  /** Present only while the order is paid enough for its Production Lock and has none yet. */
  productionWait?: OrderProductionWait;
  fulfillmentModeChange?: FulfillmentModeChange;
  finalPaymentSatisfied?: boolean;
  nextPayment?: OrderNextPayment;
  id: string;
  orderNo: string;
  status: string;
  sourcePlanMode: string;
  fulfillmentMode: string;
  recipientName: string;
  recipientPhone: string;
  recipientEmail: string;
  deliveryAddressJson: string;
  currentQuote?: OrderQuoteSummary;
  items: RingItemSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface GetOrderTimelineRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface TimelineEventItem {
  eventType: string;
  title: string;
  description: string;
  occurredAt: string;
  status: string;
  source: 'RECORDED' | 'DERIVED';
}

export interface StageGateItem {
  stageCode: string;
  stageName: string;
  status: string;
  isCurrent: boolean;
  completedAt?: string;
  source: 'RECORDED' | 'DERIVED';
}

export interface GetOrderTimelineResponse {
  orderId: string;
  orderNo: string;
  currentStatus: string;
  events: TimelineEventItem[];
  stageGates: StageGateItem[];
}

export interface GetRingItemDetailsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
}

export interface GetMemoryContentEligibilityRequest {
  actor: VerifiedActor;
  ringItemId: string;
}

export interface GetMemoryContentEligibilityResponse {
  eligible: boolean;
}

export interface RingItemGemstoneDetail {
  slotNumber: number;
  gemstoneSlotId: string;
  gemstoneOptionId: string;
  gemstoneType: string;
  gemstoneName: string;
  shape: string;
  caratWeight: number;
  color: string;
  clarity: string;
  certifiedGemstoneId?: string;
  certificateNumber?: string;
  /** Same value as gemstoneName. */
  optionName: string;
}

export interface ListAdminOrdersRequest {
  orderIds?: string[];
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  /** order-list-actions: one of ADMIN_ORDER_NEEDS_ACTIONS (Commerce codes only). */
  needsAction?: string;
  /** order-list-actions: orders.payment_attention_reason equals this value. */
  attention?: string;
  /** order-list-actions: only orders with a cancellation request waiting for the Manager. */
  cancellationRequested?: boolean;
  /** createdAt (default, newest first) | urgency (work bucket, then oldest first). */
  sort?: string;
  /** order-stage-filter: one of ADMIN_ORDER_STAGES; combined with status by AND (empty when outside). */
  stage?: string;
}

/** order-stage-filter (Kiệt, 2026-12-11): order stages of the Manager sidebar. BE owns the mapping. */
export const ADMIN_ORDER_STAGES = {
  DEPOSIT_DESIGN: ['AWAITING_P1', 'DESIGN_IN_PROGRESS'],
  QUOTE_PAYMENT: [
    'PENDING_FINAL_QUOTE',
    'AWAITING_FINAL_CONFIRMATION',
    'AWAITING_P2',
  ],
  PRODUCTION: ['PRODUCTION_AUTHORIZED', 'IN_PRODUCTION'],
  HANDOVER: ['READY_FOR_HANDOVER'],
  CLOSED: ['COMPLETED', 'DELIVERED', 'CANCELLED', 'EXPIRED_UNPAID'],
} as const satisfies Record<string, readonly string[]>;
export type AdminOrderStage = keyof typeof ADMIN_ORDER_STAGES;
export const ADMIN_ORDER_STAGE_CODES = Object.keys(
  ADMIN_ORDER_STAGES,
) as AdminOrderStage[];

/** order-list-actions (Kiệt, 2026-12-11): the Manager work queues of the order list. */
export const ADMIN_ORDER_NEEDS_ACTIONS = [
  'DECIDE_CANCELLATION',
  // confirm-refund-queue: a cancellation refund with bank evidence waits for the Manager.
  'CONFIRM_REFUND',
  'RESOLVE_PRODUCTION',
  'RECONCILE_PAYMENT',
  'CREATE_FINAL_QUOTE',
] as const;
export type AdminOrderNeedsAction = (typeof ADMIN_ORDER_NEEDS_ACTIONS)[number];

/** nextAction of a row: a queue code, CALL_DELIVERY_DATE (set by the Gateway) or a waiting state. */
export const ADMIN_ORDER_NEXT_ACTIONS = [
  ...ADMIN_ORDER_NEEDS_ACTIONS,
  'CALL_DELIVERY_DATE',
  'NONE_WAITING_CUSTOMER',
  'NONE_IN_PRODUCTION',
  'NONE',
] as const;

export const ADMIN_ORDER_ATTENTION_REASONS = [
  'STOCK_UNAVAILABLE',
  'PRODUCTION_LOCK_RETRY_EXHAUSTED',
  'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED',
  'P1_PAID_LATE',
  'P1_RECONCILIATION_REQUIRED',
] as const;

export interface AdminOrderDeadline {
  /** P1_DUE | FINAL_QUOTE_EXPIRES */
  kind: string;
  at: string;
}

export interface AdminOrderActionCount {
  code: string;
  count: number;
}

export interface GetAdminOrderActionCountsRequest {
  /** Present for symmetry; no filter is applied. */
  readonly scope?: string;
}

export interface GetAdminOrderActionCountsResponse {
  counts: AdminOrderActionCount[];
  /** order-stage-filter: orders per ADMIN_ORDER_STAGES code (same conditions as stage). */
  stageCounts?: AdminOrderActionCount[];
}

/** order-list-actions: one business event of an order, from records that exist. */
export interface AdminOrderEvent {
  at: string;
  type: string;
  /** Staff or customer role that caused it, when the record says. */
  actorRole?: string;
  actorUserId?: string;
  amount?: number;
  /** Short machine detail: payment stage, quote type, decision, reason code. */
  detail?: string;
}

export interface ListAdminOrderEventsRequest {
  orderId: string;
}

export interface ListAdminOrderEventsResponse {
  events: AdminOrderEvent[];
}

export interface AdminOrderSummaryItem {
  cancellationRequest?: OrderCancellationSummary;
  fulfillmentMode?: string;
  id: string;
  orderNo: string;
  status: string;
  sourcePlanMode: string;
  ownerCustomerIdentityId: string;
  recipientName?: string;
  recipientPhone?: string;
  recipientEmail?: string;
  itemsCount: number;
  totalAmount: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  /** order-list-actions: orders.payment_attention_reason. */
  attentionReason?: string;
  /** Succeeded payments minus succeeded refunds of the order (VND). */
  paidAmount?: number;
  /** max(current quote total - paidAmount, 0); 0 once cancelled. */
  dueAmount?: number;
  nextAction?: string;
  nextDeadline?: AdminOrderDeadline;
}

export interface ListAdminOrdersResponse {
  items: AdminOrderSummaryItem[];
  total: number;
  page: number;
  limit: number;
}

export interface GetAdminOrderDetailsRequest {
  orderId: string;
}

export interface AdminCustomerInfo {
  customerIdentityId: string;
  guestEmail?: string;
  guestPhone?: string;
  guestEmailVerifiedAt?: string;
}

export interface GetAdminOrderDetailsResponse {
  cancellationRequest?: OrderCancellationSummary;
  fulfillmentModeChange?: FulfillmentModeChange;
  attentionReason?: OrderPaymentAttentionReason;
  paymentAttentionTransactionIds?: string[];
  stockShortages?: StockShortage[];
  id: string;
  orderNo: string;
  status: string;
  sourcePlanMode: string;
  fulfillmentMode?: string;
  customer: AdminCustomerInfo;
  recipientName?: string;
  recipientPhone?: string;
  recipientEmail?: string;
  deliveryAddressJson?: string;
  preP1EvidenceJson?: string;
  currentQuote?: OrderQuoteSummary;
  items: RingItemSummary[];
  cancelledAt?: string;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GetRingItemDetailsResponse {
  id: string;
  orderId: string;
  itemNo: number;
  sourceRingDesignDraftId: string;
  currentVersionId: string;
  versionNo: number;
  templateVariantId: string;
  templateCode: string;
  templateName: string;
  materialName: string;
  targetSize: number;
  personalizationPackage: string;
  memoryEnabled: boolean;
  maintenancePlan?: string;
  gemstones: RingItemGemstoneDetail[];
  replacementCertificates?: ReplacementCertificate[];
  createdAt: string;
}

export interface ListRingItemVersionsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
}

export interface RingItemVersionSummary {
  id: string;
  versionNo: number;
  status: string;
  targetSize: number;
  personalizationPackage: string;
  memoryEnabled: boolean;
  changeReason?: string;
  templateVariantId: string;
  templateCode: string;
  templateName: string;
  materialName: string;
  gemstones: RingItemGemstoneDetail[];
  createdAt: string;
  revision: string;
  revisionKind?: string;
  submittedAt?: string;
  customerConfirmedAt?: string;
  parentVersionId?: string;
  /** True for the ring item's current version. proto3 drops false on the wire, so absent means false. */
  isCurrent?: boolean;
}

export interface ListRingItemVersionsResponse {
  ringItemId: string;
  orderId: string;
  versions: RingItemVersionSummary[];
  /** Absent for NONE ring items. */
  designEdit?: RingItemDesignEditState;
}

export interface RingItemGemstoneInput {
  slotNumber: number;
  gemstoneOptionId: string;
}

export interface UpdateCurrentRingItemVersionRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  targetSize?: number;
  changeReason?: string;
  memoryEnabled?: boolean;
  gemstoneSelections?: RingItemGemstoneInput[];
  expectedVersionId?: string;
  expectedRevision?: string;
}

export interface UpdateCurrentRingItemVersionResponse {
  ringItemId: string;
  versionId: string;
  versionNo: number;
  status: string;
  targetSize: number;
  changeReason?: string;
  updatedAt: string;
  revision: string;
}

export interface ListOrderQuotesRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface QuoteMaintenancePlan {
  planCode: string;
  policyVersion: string;
  coveredServices: string[];
  excludedServices: string[];
  maxCompletedBenefits: number;
  periodMonths: number;
  durationMonths?: number;
}

/** Structured gemstone behind a GEMSTONE quote line. */
export interface QuoteLineGemstone {
  /** Set when the line covers exactly one identifiable slot. */
  slotNumber?: number;
  gemstoneOptionId: string;
  optionName: string;
  certifiedGemstoneId?: string;
  certificateNumber?: string;
  /** Slots covered when one line carries quantity > 1; slotNumber is then unset. */
  slotNumbers: number[];
}

export interface QuoteLineItem {
  id: string;
  componentType: string;
  description?: string;
  quantity: number;
  unitAmount: number;
  lineAmount: number;
  priceSourceType: string;
  ringItemId?: string;
  maintenancePlan?: QuoteMaintenancePlan;
  gemstone?: QuoteLineGemstone;
}

export interface FullQuoteDetail {
  id: string;
  quoteNo: string;
  quoteType: string;
  versionNo: number;
  status: string;
  subtotalAmount: number;
  deliveryAmount: number;
  adjustmentAmount: number;
  totalAmount: number;
  currency: string;
  items: QuoteLineItem[];
  createdAt: string;
  validUntil?: string;
  issuedAt?: string;
  acceptedAt?: string;
  revision?: string;
  rejectionReason?: string;
  rejectedAt?: string;
  rejectedByCustomerIdentityId?: string;
  /** Current claim service quote only (G11.4a). */
  paidAmount?: number;
  carriedOverAmount?: number;
  amountDue?: number;
  pendingRefundAmount?: number;
}

export interface ListOrderQuotesResponse {
  orderId: string;
  quotes: FullQuoteDetail[];
}

export interface CancelOrderRequest {
  actor: VerifiedActor;
  orderId: string;
  reason?: string;
}

export interface CancelOrderResponse {
  orderId: string;
  status: string;
  cancelledAt: string;
  cancellationReason?: string;
}

export interface QuoteLineItemInput {
  ringItemId?: string;
  componentType: string;
  description?: string;
  quantity?: number;
  unitAmount: number;
  lineAmount: number;
  priceSourceType?: string;
}

export interface CreateFinalQuoteRequest {
  orderId: string;
  subtotalAmount?: number;
  deliveryAmount?: number;
  adjustmentAmount?: number;
  totalAmount?: number;
  currency?: string;
  validUntil?: string;
  staffUserId?: string;
  items: QuoteLineItemInput[];
  requestId?: string;
}

export interface PreviewFinalQuoteRequest {
  orderId: string;
}

export interface FinalQuotePreviewGemstone {
  ringItemId: string;
  slotNumber: number;
  gemstoneOptionId: string;
  optionName: string;
  certifiedGemstoneId?: string;
  certificateNumber?: string;
}

export interface FinalQuotePreviewItem {
  ringItemId: string;
  componentType: string;
  description?: string;
  quantity: number;
  unitAmount: number;
  lineAmount: number;
  priceSourceType: string;
  gemstone?: FinalQuotePreviewGemstone;
}

export interface PreviewFinalQuoteResponse {
  orderId: string;
  currency: string;
  items: FinalQuotePreviewItem[];
  maintenanceItems: FinalQuotePreviewItem[];
  subtotalAmount: number;
  deliveryAmount: number;
  adjustmentAmount: number;
  totalAmount: number;
}

export interface UpdateQuoteLineItemInput {
  id?: string;
  ringItemId?: string;
  componentType: string;
  description?: string;
  quantity?: number;
  unitAmount: number;
  lineAmount: number;
  priceSourceType?: string;
}

export interface UpdateFinalQuoteRequest {
  orderId: string;
  quoteId: string;
  subtotalAmount?: number;
  deliveryAmount?: number;
  adjustmentAmount?: number;
  totalAmount?: number;
  validUntil?: string;
  staffUserId?: string;
  items?: UpdateQuoteLineItemInput[];
  expectedRevision?: string;
}

export interface PublishFinalQuoteRequest {
  orderId: string;
  quoteId: string;
  staffUserId?: string;
  expectedRevision?: string;
}

export interface GetOrderQuoteByIdRequest {
  actor?: VerifiedActor;
  orderId: string;
  quoteId: string;
}

export interface FinalConfirmationItemSummary {
  id: string;
  ringItemId: string;
  ringItemVersionId: string;
  versionNo: number;
}

export interface ConfirmFinalQuoteRequest {
  actor: VerifiedActor;
  orderId: string;
  quoteId?: string;
  notes?: string;
}

export interface ConfirmFinalQuoteResponse {
  confirmationId: string;
  orderId: string;
  quoteId: string;
  status: string;
  confirmedAt: string;
  nextOrderStatus: string;
  items: FinalConfirmationItemSummary[];
}

export interface RejectFinalQuoteRequest {
  actor: VerifiedActor;
  orderId: string;
  quoteId?: string;
  reason: string;
}

export interface RejectFinalQuoteResponse {
  orderId: string;
  quoteId: string;
  status: string;
  reason: string;
  updatedOrderStatus: string;
}

export interface GetOrderFinalConfirmationsRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface FinalConfirmationDetail {
  id: string;
  orderId: string;
  quoteId: string;
  quoteNo: string;
  quoteTotalAmount: number;
  confirmedByCustomerIdentityId: string;
  status: string;
  confirmedAt: string;
  invalidatedAt?: string;
  invalidationReason?: string;
  items: FinalConfirmationItemSummary[];
}

export interface GetOrderFinalConfirmationsResponse {
  orderId: string;
  confirmations: FinalConfirmationDetail[];
  productionBlock?: ProductionBlock;
}

export interface ProductionBlock {
  reason: 'CONFLICT' | 'RETRYING';
  code: string;
}

export interface ListOrderPaymentsRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface PaymentTransactionSummary {
  id: string;
  orderId: string;
  paymentStage: string;
  transactionType: string;
  amount: number;
  currency: string;
  status: string;
  provider?: string;
  paymentMethod?: string;
  requestedAt: string;
  completedAt?: string;
  receiptNo?: string;
}

export interface ListOrderPaymentsResponse {
  orderId: string;
  totalPaidAmount: number;
  currency: string;
  payments: PaymentTransactionSummary[];
}

export interface GetOrderPaymentByIdRequest {
  actor: VerifiedActor;
  orderId: string;
  transactionId: string;
}

export interface PaymentTransactionDetail {
  id: string;
  orderId: string;
  paymentStage: string;
  transactionType: string;
  amount: number;
  currency: string;
  status: string;
  provider?: string;
  paymentMethod?: string;
  providerOrderCode?: string;
  providerTransactionId?: string;
  providerReference?: string;
  relatedTransactionId?: string;
  requestedAt: string;
  completedAt?: string;
  failedAt?: string;
  failureReason?: string;
  receiptNo?: string;
  receiptIssuedAt?: string;
  metadataJson?: string;
}

export interface GetPaymentReceiptRequest {
  actor: VerifiedActor;
  orderId: string;
  transactionId: string;
  includePdf?: boolean;
}

export interface PaymentReceiptDetail {
  receiptNo: string;
  transactionId: string;
  orderId: string;
  orderNo: string;
  paymentStage: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  completedAt: string;
  recipientName: string;
  issuedAt: string;
  pdfBytes?: Buffer;
}

export interface GetOrderInvoiceRequest {
  actor: VerifiedActor;
  orderId: string;
  includePdf?: boolean;
}

export interface InvoiceItemSummary {
  componentType: string;
  description: string;
  quantity: number;
  unitAmount: number;
  lineAmount: number;
}

export interface InvoicePaymentRecord {
  paymentStage: string;
  amount: number;
  completedAt: string;
  receiptNo?: string;
}

export interface OrderInvoiceDetail {
  invoiceNo: string;
  orderId: string;
  orderNo: string;
  status: string;
  issuedAt: string;
  totalAmount: number;
  totalPaidAmount: number;
  remainingAmount: number;
  currency: string;
  recipientName: string;
  recipientPhone?: string;
  deliveryAddressJson?: string;
  items: InvoiceItemSummary[];
  paymentTransactions: InvoicePaymentRecord[];
  pdfBytes?: Buffer;
}

export interface CreateRefundRequestMessage {
  transactionId: string;
  refundAmount: number;
  reason: string;
  notes?: string;
  staffUserId?: string;
  claimId?: string;
  actor?: VerifiedActor;
  /** C3: source payment whose payer receives the refund (chosen with the customer). */
  refundDestinationTransactionId?: string;
  /** C3: how the customer confirmed the destination; required with a destination. */
  refundDestinationNote?: string;
}

export interface GetReturnRefundLimitRequest {
  readonly actor: VerifiedActor;
  readonly transactionId: string;
  readonly claimId: string;
}

export interface ReturnRefundLimit {
  readonly transactionId: string;
  readonly claimId: string;
  readonly ringItemId: string;
  readonly returnReceiptId: string;
  readonly currency: string;
  /** The refund ceiling. The Manager may enter any amount up to it. */
  readonly maximumRefundAmount: number;
  /** C3: suggested amount, never above `maximumRefundAmount`. Absent from an older Commerce. */
  readonly suggestedRefundAmount?: number;
  readonly breakdown?: ReturnRefundBreakdown;
}

/** C3: how `suggestedRefundAmount` is made of the ring price and the maintenance plan price. */
export interface ReturnRefundBreakdown {
  readonly ringAmount: number;
  readonly maintenancePlanAmount: number;
  readonly maintenancePlanRefundable: boolean;
  readonly maintenancePlanUsed: boolean;
}

export interface CreateRefundResponse {
  refundTransactionId: string;
  originalTransactionId: string;
  orderId: string;
  refundAmount: number;
  currency: string;
  status: string;
  requestedAt: string;
  reason: string;
}

export interface ListClaimQuotesRequest {
  claimId: string;
  actor: VerifiedActor;
}

export interface ListClaimQuotesResponse {
  quotes: FullQuoteDetail[];
}

export interface ListAdminClaimQuotesRequest {
  claimId: string;
  actor: VerifiedActor;
}

export interface AdminClaimQuoteDetail {
  quote: FullQuoteDetail;
  /** UNPAID | PENDING | PAID | REFUNDED */
  paymentStatus: string;
  paidAmount: number;
  refundedAmount: number;
  pendingAmount: number;
}

export interface ListAdminClaimQuotesResponse {
  quotes: AdminClaimQuoteDetail[];
}

export interface AcceptServiceQuoteRequest {
  claimId: string;
  quoteId: string;
  actor: VerifiedActor;
}

export interface AcceptServiceQuoteResponse {
  success: boolean;
  quoteId: string;
  status: string;
  acceptedAt: string;
}

export interface CreateOrderPaymentLinkRequest {
  orderId: string;
  paymentStage?: string;
  expectedQuoteId?: string;
  deliveryId?: string;
  expectedAmountDue?: number;
  returnUrl?: string;
  cancelUrl?: string;
  actor: VerifiedActor;
}

export type OrderPaymentAttentionReason =
  | 'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED'
  | 'P1_PAID_LATE'
  | 'P1_RECONCILIATION_REQUIRED'
  | 'PRODUCTION_LOCK_RETRY_EXHAUSTED'
  | 'STOCK_UNAVAILABLE';

/** Ring blank or ordinary gemstone options too short to create the Production Lock. */
export interface StockShortage {
  templateVariantId?: string;
  gemstoneOptionIds: string[];
}

export interface PaymentLinkResponse {
  transactionId: string;
  orderCode: number | string;
  checkoutUrl: string;
  qrCode: string;
  amount: number;
  amountDue?: number;
  currency: string;
  paymentStage: string;
  status: string;
  expiresAt?: string;
}

export interface ListClaimPaymentsRequest {
  claimId: string;
  actor: VerifiedActor;
}

export interface ClaimPaymentAttempt {
  transactionId: string;
  quoteId: string;
  status: string;
  amount: number;
  createdAt: string;
  expiresAt?: string;
  paidAt?: string;
  checkoutUrl?: string;
}

export interface ListClaimPaymentsResponse {
  payments: ClaimPaymentAttempt[];
}

export interface PayosWebhookRequest {
  code: string;
  desc: string;
  success: boolean;
  dataJson: string;
  signature: string;
}

export interface PayosWebhookResponse {
  success: boolean;
  applied?: boolean;
  message: string;
  transactionId?: string;
  status?: string;
  orderId?: string;
}

export interface ReconcilePaymentTransactionRequest {
  transactionId: string;
  actor: VerifiedActor;
}

export interface CreateClaimPaymentLinkRequest {
  claimId: string;
  expectedQuoteId: string;
  expectedAmountDue?: number;
  returnUrl?: string;
  cancelUrl?: string;
  actor: VerifiedActor;
}

export interface GetOrderPersonalizationContextRequest {
  orderId: string;
}

export interface PersonalizationRingItem {
  ringItemId: string;
  itemNo: number;
  currentVersionId: string;
  personalizationPackage: string;
  versionStatus: string;
  versionNo?: number;
  revisionKind?: string;
  customerConfirmedAt?: string;
  /** design-review-3d: template of the current version (Manager 3D view; read-only facts). */
  templateVariantId?: string;
  ringTemplateId?: string;
  templateCode?: string;
}

export interface GetOrderPersonalizationContextResponse {
  orderId: string;
  ownerCustomerIdentityId: string;
  status: string;
  p1Paid: boolean;
  sourcePlanMode: string;
  ringItems: PersonalizationRingItem[];
}

/** D-P-20 Ring Item Version lifecycle (internal, Operations personalization). */
export const RING_ITEM_VERSION_STATUS_VALUES = [
  'DRAFT',
  'READY_FOR_REVIEW',
  'SUBMITTED',
  'IN_REVIEW',
  'MANAGER_APPROVED',
  'CHANGES_REQUESTED',
  'WITHDRAWN',
  'DISCARDED',
  'SUPERSEDED',
  'CANCELLED',
] as const;

export interface CreateRingItemVersionFromCurrentRequest {
  ringItemId: string;
  baseVersionId: string;
  changeReason: string;
  createdByUserId?: string;
  /** CUSTOMER_EDIT | MANAGER_REQUESTED (V1/V2 2026-12-07). */
  revisionKind?: string;
}

/** proto3 without loader defaults: false / 0 / "" may be absent. */
export interface RingItemVersionStatusResponse {
  ringItemId: string;
  ringItemVersionId: string;
  versionNo: number;
  status: string;
  previousStatus?: string;
  changed?: boolean;
  parentVersionId?: string;
}

export interface OrderingServiceHandler {
  getOrderProductionContext(
    request: GetOrderProductionContextRequest,
  ): Promise<GetOrderProductionContextResponse>;
  markOrderProductionStarted(
    request: MarkOrderProductionStartedRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  switchReturnedDeliveryToPickup(
    request: SwitchReturnedDeliveryToPickupRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  checkDeliveryPaymentCutoff(
    request: CheckDeliveryPaymentCutoffRequest,
  ): Promise<CheckDeliveryPaymentCutoffResponse>;
  getPickupOrderContext(
    request: GetPickupOrderContextRequest,
  ): Promise<GetPickupOrderContextResponse>;
  getOrderNumbers(
    request: GetOrderNumbersRequest,
  ): Promise<GetOrderNumbersResponse>;
  getSoldRingEntitlementContext(
    request: GetSoldRingEntitlementContextRequest,
  ): Promise<GetSoldRingEntitlementContextResponse>;
  getOrderDeliveryContext(
    request: GetOrderDeliveryContextRequest,
  ): Promise<GetOrderDeliveryContextResponse>;
  beginHandoverRecovery(
    request: BeginHandoverRecoveryRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  markOrderReadyForHandover(
    request: MarkOrderReadyForHandoverRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  completeOrderAfterHandover(
    request: CompleteOrderAfterHandoverRequest,
  ): Promise<OrderHandoverTransitionResponse>;
  createOrder(request: CreateOrderRequest): Promise<CreateOrderResponse>;
  listOrders(request: ListOrdersRequest): Promise<ListOrdersResponse>;
  listGuestIdentityOrders(
    request: ListGuestIdentityOrdersRequest,
  ): Promise<ListOrdersResponse>;
  getOrderById(request: GetOrderByIdRequest): Promise<GetOrderByIdResponse>;
  getOrderTimeline(
    request: GetOrderTimelineRequest,
  ): Promise<GetOrderTimelineResponse>;
  getRingItemDetails(
    request: GetRingItemDetailsRequest,
  ): Promise<GetRingItemDetailsResponse>;
  getMemoryContentEligibility(
    request: GetMemoryContentEligibilityRequest,
  ): Promise<GetMemoryContentEligibilityResponse>;
  listAdminOrders(
    request: ListAdminOrdersRequest,
  ): Promise<ListAdminOrdersResponse>;
  getAdminOrderDetails(
    request: GetAdminOrderDetailsRequest,
  ): Promise<GetAdminOrderDetailsResponse>;
  getAdminOrderActionCounts(
    request: GetAdminOrderActionCountsRequest,
  ): Promise<GetAdminOrderActionCountsResponse>;
  listAdminOrderEvents(
    request: ListAdminOrderEventsRequest,
  ): Promise<ListAdminOrderEventsResponse>;
  listRingItemVersions(
    request: ListRingItemVersionsRequest,
  ): Promise<ListRingItemVersionsResponse>;
  updateCurrentRingItemVersion(
    request: UpdateCurrentRingItemVersionRequest,
  ): Promise<UpdateCurrentRingItemVersionResponse>;
  openRingItemDesignDraft(
    request: OpenRingItemDesignDraftRequest,
  ): Promise<RingItemVersionStatusResponse>;
  discardRingItemDesignDraft(
    request: DiscardRingItemDesignDraftRequest,
  ): Promise<RingItemVersionStatusResponse>;
  confirmRingItemDesign(
    request: ConfirmRingItemDesignRequest,
  ): Promise<ConfirmRingItemDesignResponse>;
  listOrderQuotes(
    request: ListOrderQuotesRequest,
  ): Promise<ListOrderQuotesResponse>;
  getOrderPersonalizationContext(
    request: GetOrderPersonalizationContextRequest,
  ): Promise<GetOrderPersonalizationContextResponse>;
  createRingItemVersionFromCurrent(
    request: CreateRingItemVersionFromCurrentRequest,
  ): Promise<RingItemVersionStatusResponse>;
  cancelOrder(request: CancelOrderRequest): Promise<CancelOrderResponse>;
  requestOrderCancellation(
    request: RequestOrderCancellationRequest,
  ): Promise<OrderCancellationSummary>;
  decideOrderCancellation(
    request: DecideOrderCancellationRequest,
  ): Promise<OrderCancellationSummary>;
  resumeOrderCancellation(
    request: ResumeOrderCancellationRequest,
  ): Promise<OrderCancellationSummary>;
  retryProductionLock(
    request: RetryProductionLockRequest,
  ): Promise<RetryProductionLockResponse>;
  cancelUnclaimedOrder(
    request: CancelUnclaimedOrderRequest,
  ): Promise<OrderCancellationSummary>;
  getOrderCancellation(
    request: GetOrderCancellationRequest,
  ): Promise<OrderCancellationDetail>;
  recordStoreCashPayment(
    request: RecordStoreCashPaymentRequest,
  ): Promise<StoreCashPaymentResponse>;
  createFinalQuote(request: CreateFinalQuoteRequest): Promise<FullQuoteDetail>;
  previewFinalQuote(
    request: PreviewFinalQuoteRequest,
  ): Promise<PreviewFinalQuoteResponse>;
  updateFinalQuote(request: UpdateFinalQuoteRequest): Promise<FullQuoteDetail>;
  publishFinalQuote(
    request: PublishFinalQuoteRequest,
  ): Promise<FullQuoteDetail>;
  getOrderQuoteById(
    request: GetOrderQuoteByIdRequest,
  ): Promise<FullQuoteDetail>;
  confirmFinalQuote(
    request: ConfirmFinalQuoteRequest,
  ): Promise<ConfirmFinalQuoteResponse>;
  rejectFinalQuote(
    request: RejectFinalQuoteRequest,
  ): Promise<RejectFinalQuoteResponse>;
  getOrderFinalConfirmations(
    request: GetOrderFinalConfirmationsRequest,
  ): Promise<GetOrderFinalConfirmationsResponse>;
  listOrderPayments(
    request: ListOrderPaymentsRequest,
  ): Promise<ListOrderPaymentsResponse>;
  getOrderPaymentById(
    request: GetOrderPaymentByIdRequest,
  ): Promise<PaymentTransactionDetail>;
  getPaymentReceipt(
    request: GetPaymentReceiptRequest,
  ): Promise<PaymentReceiptDetail>;
  getOrderInvoice(request: GetOrderInvoiceRequest): Promise<OrderInvoiceDetail>;
  createRefundRequest(
    request: CreateRefundRequestMessage,
  ): Promise<CreateRefundResponse>;
  getReturnRefundLimit(
    request: GetReturnRefundLimitRequest,
  ): Promise<ReturnRefundLimit>;
}

export interface ManageClaimServiceQuoteRequest {
  readonly actor: VerifiedActor;
  readonly claimId: string;
  readonly requestId: string;
  readonly action: 'ISSUE' | 'REVISE' | 'VOID';
  readonly expectedQuoteId?: string;
  readonly decisionEventId?: string;
  readonly reason?: string;
  readonly quantity?: number;
  /** Token from the preview (covers price, decision, quote status and service-fee payments); a mismatch fails with 409 QUOTE_PREVIEW_CHANGED:<current token>. */
  readonly expectedPreviewToken?: string;
}
export interface PreviewClaimServiceQuoteRequest {
  readonly actor: VerifiedActor;
  readonly claimId: string;
  readonly action: 'ISSUE' | 'REVISE';
  readonly expectedQuoteId?: string;
  readonly decisionEventId?: string;
  readonly quantity?: number;
}
export interface ClaimServiceQuotePreviewLine {
  readonly code: string;
  readonly description: string;
  readonly quantity: number;
  readonly unitAmount: number;
  readonly amount: number;
}
export interface ClaimServiceQuotePreview {
  readonly claimId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly decisionEventId: string;
  readonly decisionVersion: number;
  readonly decisionCode: string;
  readonly serviceCode: string;
  readonly requestedSize?: number;
  readonly lines: ClaimServiceQuotePreviewLine[];
  readonly totalAmount: number;
  readonly currency: string;
  /** Paid service-fee credit on the claim that would be applied to this quote. */
  readonly creditApplied: number;
  readonly amountDue: number;
  /** Credit above the new total; refunded when the customer accepts. */
  readonly surplusAmount: number;
  /** NEW | INCREASE | DECREASE | SAME relative to the current open quote. */
  readonly impact: string;
  readonly currentQuoteId?: string;
  readonly currentQuoteVersion?: number;
  readonly currentQuoteTotal?: number;
  readonly previewToken: string;
}
export interface DeclineClaimServiceQuoteRequest {
  readonly actor: VerifiedActor;
  readonly claimId: string;
  readonly quoteId: string;
  readonly reason?: string;
}
export const ADMIN_PAYMENT_STATUSES = [
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'EXPIRED',
  'CANCELLED',
] as const;
export const ADMIN_PAYMENT_STAGES = [
  'DEPOSIT_P1',
  'MILESTONE_P2',
  'FINAL_P3',
  'FULL_PAYMENT',
  'SERVICE_FEE',
  'REDELIVERY_FEE',
] as const;
export const ADMIN_PAYMENT_TYPES = ['PAYMENT', 'REFUND'] as const;

export interface ListAdminPaymentsRequest {
  readonly actor: VerifiedActor;
  readonly orderId?: string;
  readonly claimId?: string;
  readonly page: number;
  readonly limit: number;
  readonly includeSettlementEvidence?: boolean;
  readonly status?: (typeof ADMIN_PAYMENT_STATUSES)[number];
  readonly stages?: readonly (typeof ADMIN_PAYMENT_STAGES)[number][];
  readonly transactionType?: (typeof ADMIN_PAYMENT_TYPES)[number];
}
export interface AdminPaymentItem {
  readonly transactionId: string;
  readonly orderId?: string;
  readonly claimId?: string;
  readonly quoteId?: string;
  readonly stage: string;
  readonly transactionType: string;
  readonly amount: number;
  readonly currency: string;
  readonly status: string;
  readonly payosOrderCode?: string;
  readonly providerReference?: string;
  readonly statusBeforeReconcile?: string;
  readonly statusAfterReconcile?: string;
  readonly requestedAt: string;
  readonly completedAt?: string;
  readonly settlementEvidenceRequestId?: string;
  readonly settlementEvidenceUrl?: string;
  readonly transferReference?: string;
  /** Succeeded order payments only: remaining refundable amount of the payment. */
  readonly refundable?: number;
  readonly refundableByRingItem?: readonly RefundableRingItem[];
}
export interface RefundableRingItem {
  readonly ringItemId: string;
  readonly amount: number;
}
export interface ListAdminPaymentsResponse {
  readonly items?: AdminPaymentItem[];
  readonly page: number;
  readonly limit: number;
  readonly total: number;
}

/** receipts-summary: bucket size of GET /admin/payments/summary. */
export const ADMIN_PAYMENT_SUMMARY_GROUPS = ['day', 'week', 'month'] as const;
export type AdminPaymentSummaryGroup =
  (typeof ADMIN_PAYMENT_SUMMARY_GROUPS)[number];
/** receipts-summary: the longest range one summary covers, in days. */
export const ADMIN_PAYMENT_SUMMARY_MAX_DAYS = 366;

export interface GetAdminPaymentSummaryRequest {
  readonly actor: VerifiedActor;
  /** Inclusive YYYY-MM-DD dates in Asia/Ho_Chi_Minh. */
  readonly from: string;
  readonly to: string;
  readonly groupBy: AdminPaymentSummaryGroup;
}
export interface AdminPaymentStageAmount {
  readonly stage: string;
  readonly amount: number;
}
export interface AdminPaymentSummaryTotals {
  readonly received: number;
  readonly refunded: number;
  readonly net: number;
  readonly transactions: number;
  readonly byStage: AdminPaymentStageAmount[];
  readonly afterSales: number;
}
export interface AdminPaymentSummaryBucket {
  readonly start: string;
  readonly end: string;
  readonly received: number;
  readonly refunded: number;
  readonly net: number;
  readonly transactions: number;
}
export interface AdminPaymentSummary {
  readonly currency: string;
  readonly from: string;
  readonly to: string;
  readonly groupBy: string;
  readonly totals: AdminPaymentSummaryTotals;
  readonly buckets?: AdminPaymentSummaryBucket[];
}
export interface GetClaimFinanceStatusRequest {
  readonly claimId: string;
}
export interface GetClaimFinanceStatusResponse {
  readonly quoteId?: string;
  readonly accepted: boolean;
  readonly paid: boolean;
  readonly hasPendingRefund: boolean;
  readonly ringRefundSettled: boolean;
  readonly quoteStatus?: string;
  readonly decisionEventId?: string;
}
export interface RecordRefundSettlementEvidenceRequest {
  readonly actor: VerifiedActor;
  readonly refundTransactionId: string;
  readonly requestId: string;
  readonly transferReference: string;
  readonly evidenceBytes: Uint8Array;
  readonly contentType: string;
  readonly expectedEvidenceRequestId?: string;
}
export interface ConfirmRefundSettlementRequest {
  readonly actor: VerifiedActor;
  readonly refundTransactionId: string;
  readonly expectedEvidenceRequestId: string;
}
export interface RefundSettlementResponse {
  readonly refundTransactionId: string;
  readonly status: string;
  readonly evidenceRequestId: string;
  readonly confirmedAt?: string;
}

export interface CommerceOrderingServiceClient {
  manageClaimServiceQuote(
    request: ManageClaimServiceQuoteRequest,
    metadata?: Metadata,
  ): Observable<FullQuoteDetail>;
  previewClaimServiceQuote(
    request: PreviewClaimServiceQuoteRequest,
    metadata?: Metadata,
  ): Observable<ClaimServiceQuotePreview>;
  declineClaimServiceQuote(
    request: DeclineClaimServiceQuoteRequest,
    metadata?: Metadata,
  ): Observable<FullQuoteDetail>;
  listAdminPayments(
    request: ListAdminPaymentsRequest,
    metadata?: Metadata,
  ): Observable<ListAdminPaymentsResponse>;
  getAdminPaymentSummary(
    request: GetAdminPaymentSummaryRequest,
    metadata?: Metadata,
  ): Observable<AdminPaymentSummary>;
  getClaimFinanceStatus(
    request: GetClaimFinanceStatusRequest,
    metadata?: Metadata,
  ): Observable<GetClaimFinanceStatusResponse>;
  recordRefundSettlementEvidence(
    request: RecordRefundSettlementEvidenceRequest,
    metadata?: Metadata,
  ): Observable<RefundSettlementResponse>;
  confirmRefundSettlement(
    request: ConfirmRefundSettlementRequest,
    metadata?: Metadata,
  ): Observable<RefundSettlementResponse>;
  listMyRefundDestinations(
    request: ListRefundDestinationsRequest,
    metadata?: Metadata,
  ): Observable<ListRefundDestinationsResponse>;
  listRefundDestinations(
    request: ListRefundDestinationsRequest,
    metadata?: Metadata,
  ): Observable<ListRefundDestinationsResponse>;
  previewRefundPayout(
    request: PreviewRefundPayoutRequest,
    metadata?: Metadata,
  ): Observable<RefundPayoutPreview>;
  createRefundPayout(
    request: CreateRefundPayoutRequest,
    metadata?: Metadata,
  ): Observable<RefundPayoutView>;
  getPayoutWalletBalance(
    request: GetPayoutWalletBalanceRequest,
    metadata?: Metadata,
  ): Observable<PayoutWalletBalance>;
  listRefundPayouts(
    request: ListRefundPayoutsRequest,
    metadata?: Metadata,
  ): Observable<ListRefundPayoutsResponse>;
  refreshRefundPayout(
    request: RefreshRefundPayoutRequest,
    metadata?: Metadata,
  ): Observable<RefundPayoutView>;
  getOrderProductionContext(
    request: GetOrderProductionContextRequest,
    metadata?: Metadata,
  ): Observable<GetOrderProductionContextResponse>;
  markOrderProductionStarted(
    request: MarkOrderProductionStartedRequest,
    metadata?: Metadata,
  ): Observable<OrderHandoverTransitionResponse>;
  switchReturnedDeliveryToPickup(
    request: SwitchReturnedDeliveryToPickupRequest,
    metadata?: Metadata,
  ): Observable<OrderHandoverTransitionResponse>;
  checkDeliveryPaymentCutoff(
    request: CheckDeliveryPaymentCutoffRequest,
    metadata?: Metadata,
  ): Observable<CheckDeliveryPaymentCutoffResponse>;
  getPickupOrderContext(
    request: GetPickupOrderContextRequest,
    metadata?: Metadata,
  ): Observable<GetPickupOrderContextResponse>;
  getOrderNumbers(
    request: GetOrderNumbersRequest,
    metadata?: Metadata,
  ): Observable<GetOrderNumbersResponse>;
  getSoldRingEntitlementContext(
    request: GetSoldRingEntitlementContextRequest,
    metadata?: Metadata,
  ): Observable<GetSoldRingEntitlementContextResponse>;
  getOrderDeliveryContext(
    request: GetOrderDeliveryContextRequest,
    metadata?: Metadata,
  ): Observable<GetOrderDeliveryContextResponse>;
  beginHandoverRecovery(
    request: BeginHandoverRecoveryRequest,
    metadata?: Metadata,
  ): Observable<OrderHandoverTransitionResponse>;
  markOrderReadyForHandover(
    request: MarkOrderReadyForHandoverRequest,
    metadata?: Metadata,
  ): Observable<OrderHandoverTransitionResponse>;
  completeOrderAfterHandover(
    request: CompleteOrderAfterHandoverRequest,
    metadata?: Metadata,
  ): Observable<OrderHandoverTransitionResponse>;
  createOrder(
    request: CreateOrderRequest,
    metadata?: Metadata,
  ): Observable<CreateOrderResponse>;
  listOrders(
    request: ListOrdersRequest,
    metadata?: Metadata,
  ): Observable<ListOrdersResponse>;
  listGuestIdentityOrders(
    request: ListGuestIdentityOrdersRequest,
    metadata?: Metadata,
  ): Observable<ListOrdersResponse>;
  getOrderById(
    request: GetOrderByIdRequest,
    metadata?: Metadata,
  ): Observable<GetOrderByIdResponse>;
  getOrderTimeline(
    request: GetOrderTimelineRequest,
    metadata?: Metadata,
  ): Observable<GetOrderTimelineResponse>;
  getRingItemDetails(
    request: GetRingItemDetailsRequest,
    metadata?: Metadata,
  ): Observable<GetRingItemDetailsResponse>;
  getMemoryContentEligibility(
    request: GetMemoryContentEligibilityRequest,
    metadata?: Metadata,
  ): Observable<GetMemoryContentEligibilityResponse>;
  listAdminOrders(
    request: ListAdminOrdersRequest,
    metadata?: Metadata,
  ): Observable<ListAdminOrdersResponse>;
  getAdminOrderDetails(
    request: GetAdminOrderDetailsRequest,
    metadata?: Metadata,
  ): Observable<GetAdminOrderDetailsResponse>;
  getAdminOrderActionCounts(
    request: GetAdminOrderActionCountsRequest,
    metadata?: Metadata,
  ): Observable<GetAdminOrderActionCountsResponse>;
  listAdminOrderEvents(
    request: ListAdminOrderEventsRequest,
    metadata?: Metadata,
  ): Observable<ListAdminOrderEventsResponse>;
  listRingItemVersions(
    request: ListRingItemVersionsRequest,
    metadata?: Metadata,
  ): Observable<ListRingItemVersionsResponse>;
  openRingItemDesignDraft(
    request: OpenRingItemDesignDraftRequest,
    metadata?: Metadata,
  ): Observable<RingItemVersionStatusResponse>;
  discardRingItemDesignDraft(
    request: DiscardRingItemDesignDraftRequest,
    metadata?: Metadata,
  ): Observable<RingItemVersionStatusResponse>;
  confirmRingItemDesign(
    request: ConfirmRingItemDesignRequest,
    metadata?: Metadata,
  ): Observable<ConfirmRingItemDesignResponse>;
  updateCurrentRingItemVersion(
    request: UpdateCurrentRingItemVersionRequest,
    metadata?: Metadata,
  ): Observable<UpdateCurrentRingItemVersionResponse>;
  listOrderQuotes(
    request: ListOrderQuotesRequest,
    metadata?: Metadata,
  ): Observable<ListOrderQuotesResponse>;
  getOrderPersonalizationContext(
    request: GetOrderPersonalizationContextRequest,
    metadata?: Metadata,
  ): Observable<GetOrderPersonalizationContextResponse>;
  createRingItemVersionFromCurrent(
    request: CreateRingItemVersionFromCurrentRequest,
    metadata?: Metadata,
  ): Observable<RingItemVersionStatusResponse>;
  requestOrderCancellation(
    request: RequestOrderCancellationRequest,
    metadata?: Metadata,
  ): Observable<OrderCancellationSummary>;
  decideOrderCancellation(
    request: DecideOrderCancellationRequest,
    metadata?: Metadata,
  ): Observable<OrderCancellationSummary>;
  resumeOrderCancellation(
    request: ResumeOrderCancellationRequest,
    metadata?: Metadata,
  ): Observable<OrderCancellationSummary>;
  retryProductionLock(
    request: RetryProductionLockRequest,
    metadata?: Metadata,
  ): Observable<RetryProductionLockResponse>;
  cancelUnclaimedOrder(
    request: CancelUnclaimedOrderRequest,
    metadata?: Metadata,
  ): Observable<OrderCancellationSummary>;
  getOrderCancellation(
    request: GetOrderCancellationRequest,
    metadata?: Metadata,
  ): Observable<OrderCancellationDetail>;
  recordStoreCashPayment(
    request: RecordStoreCashPaymentRequest,
    metadata?: Metadata,
  ): Observable<StoreCashPaymentResponse>;
  cancelOrder(
    request: CancelOrderRequest,
    metadata?: Metadata,
  ): Observable<CancelOrderResponse>;
  createFinalQuote(
    request: CreateFinalQuoteRequest,
    metadata?: Metadata,
  ): Observable<FullQuoteDetail>;
  previewFinalQuote(
    request: PreviewFinalQuoteRequest,
    metadata?: Metadata,
  ): Observable<PreviewFinalQuoteResponse>;
  updateFinalQuote(
    request: UpdateFinalQuoteRequest,
    metadata?: Metadata,
  ): Observable<FullQuoteDetail>;
  publishFinalQuote(
    request: PublishFinalQuoteRequest,
    metadata?: Metadata,
  ): Observable<FullQuoteDetail>;
  getOrderQuoteById(
    request: GetOrderQuoteByIdRequest,
    metadata?: Metadata,
  ): Observable<FullQuoteDetail>;
  confirmFinalQuote(
    request: ConfirmFinalQuoteRequest,
    metadata?: Metadata,
  ): Observable<ConfirmFinalQuoteResponse>;
  rejectFinalQuote(
    request: RejectFinalQuoteRequest,
    metadata?: Metadata,
  ): Observable<RejectFinalQuoteResponse>;
  getOrderFinalConfirmations(
    request: GetOrderFinalConfirmationsRequest,
    metadata?: Metadata,
  ): Observable<GetOrderFinalConfirmationsResponse>;
  listOrderPayments(
    request: ListOrderPaymentsRequest,
    metadata?: Metadata,
  ): Observable<ListOrderPaymentsResponse>;
  getOrderPaymentById(
    request: GetOrderPaymentByIdRequest,
    metadata?: Metadata,
  ): Observable<PaymentTransactionDetail>;
  getPaymentReceipt(
    request: GetPaymentReceiptRequest,
    metadata?: Metadata,
  ): Observable<PaymentReceiptDetail>;
  getOrderInvoice(
    request: GetOrderInvoiceRequest,
    metadata?: Metadata,
  ): Observable<OrderInvoiceDetail>;
  createRefundRequest(
    request: CreateRefundRequestMessage,
    metadata?: Metadata,
  ): Observable<CreateRefundResponse>;
  getReturnRefundLimit(
    request: GetReturnRefundLimitRequest,
    metadata?: Metadata,
  ): Observable<ReturnRefundLimit>;
  listClaimQuotes(
    request: ListClaimQuotesRequest,
    metadata?: Metadata,
  ): Observable<ListClaimQuotesResponse>;
  listAdminClaimQuotes(
    request: ListAdminClaimQuotesRequest,
    metadata?: Metadata,
  ): Observable<ListAdminClaimQuotesResponse>;
  acceptServiceQuote(
    request: AcceptServiceQuoteRequest,
    metadata?: Metadata,
  ): Observable<AcceptServiceQuoteResponse>;
  createOrderPaymentLink(
    request: CreateOrderPaymentLinkRequest,
    metadata?: Metadata,
  ): Observable<PaymentLinkResponse>;
  processPayosWebhook(
    request: PayosWebhookRequest,
    metadata?: Metadata,
  ): Observable<PayosWebhookResponse>;
  reconcilePaymentTransaction(
    request: ReconcilePaymentTransactionRequest,
    metadata?: Metadata,
  ): Observable<PaymentTransactionDetail>;
  createClaimPaymentLink(
    request: CreateClaimPaymentLinkRequest,
    metadata?: Metadata,
  ): Observable<PaymentLinkResponse>;
  listClaimPayments(
    request: ListClaimPaymentsRequest,
    metadata?: Metadata,
  ): Observable<ListClaimPaymentsResponse>;
}

export interface RequestOrderCancellationRequest {
  actor: VerifiedActor;
  orderId: string;
  reason: string;
  /** C3: source payment whose payer receives the refund; required with 2+ paying accounts. */
  refundDestinationTransactionId?: string;
}
export interface CancelUnclaimedOrderRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
  reason: string;
  approvedCost?: number;
  costEvidence?: string;
}
export interface DecideOrderCancellationRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
  decision: string;
  reason: string;
  approvedCost?: number;
  costEvidence?: string;
  /** Pricing rules: the cancellation is MEMORA's fault; approvedCost must be 0, no rule needed. */
  memoraFault?: boolean;
}
/** MF02-CANCEL01: continue a PROCESSING request with its stored decision (no new input). */
export interface ResumeOrderCancellationRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
}
export interface RetryProductionLockRequest {
  actor: VerifiedActor;
  orderId: string;
}
export interface RetryProductionLockResponse {
  orderId: string;
  status: string;
  attentionReason?: OrderPaymentAttentionReason;
  stockShortages?: StockShortage[];
}
export interface GetOrderCancellationRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
}
/** Staff read of a cancellation request (G07). */
export interface OrderCancellationDetail {
  summary: OrderCancellationSummary;
  step: string;
  approvedCost?: number;
  lastError?: string;
  lastErrorAt?: string;
  /** Cost of materials already issued to production, read only. Labour is not included. */
  suggestedCost?: number;
  suggestedCostCurrency?: string;
  suggestedCostItems?: CancellationSuggestedCostItem[];
  suggestedCostNote?: string;
  /** Evidence stored with the approved cost. */
  costEvidence?: string;
  /** Pricing rules: BEFORE_PRODUCTION_LOCK | IN_PRODUCTION | READY_FOR_HANDOVER. */
  cancellationStage?: string;
  /** CANCELLATION_FEE of the stage (stored at decision; live while REQUESTED). */
  suggestedFee?: number;
  suggestedFeePricingRuleId?: string;
  /** AVAILABLE | RULE_MISSING (no ACTIVE rule for the stage) | NOT_APPLICABLE (MEMORA fault). */
  suggestedFeeStatus?: string;
  /** Stored with the decision. */
  memoraFault?: boolean;
}
export interface CancellationSuggestedCostItem {
  kind: 'STOCK_LOT' | 'CERTIFIED_GEMSTONE';
  id: string;
  quantity: number;
  /** Absent when no cost is recorded for the item. */
  unitCost?: number;
  amount: number;
}
export interface CancellationSuggestedCost {
  amount: number;
  currency: string;
  items: CancellationSuggestedCostItem[];
  note?: string;
}
/** G10.2: Store cash for an All-NONE PICKUP order. */
export interface RecordStoreCashPaymentRequest {
  actor: VerifiedActor;
  orderId: string;
  requestId: string;
  amount: number;
  note?: string;
}
export interface StoreCashPaymentResponse {
  transactionId: string;
  orderId: string;
  paymentStage: string;
  amount: number;
  currency: string;
  status: string;
  completedAt: string;
  amountDueAfter: number;
}
export interface OrderCancellationSummary {
  requestId: string;
  status: string;
  orderStatus: string;
  requestedAt: string;
  reason: string;
  requestedStage?: string;
  decisionStage?: string;
  decisionReason?: string;
  decidedAt?: string;
  paymentCredit?: number;
  deductionAmount?: number;
  refundAmount?: number;
}

// C3 (WP10): refunds paid back through PayOS Payout to an account that paid the order.
export interface ListRefundDestinationsRequest {
  readonly actor: VerifiedActor;
  readonly orderId: string;
}
export interface RefundDestination {
  readonly sourceTransactionId: string;
  readonly paymentStage: string;
  readonly amount: number;
  readonly currency: string;
  readonly eligible: boolean;
  readonly ineligibleReason?: string;
  readonly bankBin?: string;
  readonly bankName?: string;
  readonly accountLast4?: string;
  readonly payerName?: string;
  readonly paidAt?: string;
}
export interface ListRefundDestinationsResponse {
  readonly orderId: string;
  readonly destinations: readonly RefundDestination[];
  readonly selectionRequired: boolean;
  readonly defaultSourceTransactionId?: string;
  readonly collectedAmount: number;
  readonly refundedAmount: number;
  readonly refundableAmount: number;
  readonly currency: string;
  readonly automaticPayoutEnabled: boolean;
}
export interface PreviewRefundPayoutRequest {
  readonly actor: VerifiedActor;
  readonly refundTransactionId: string;
}
export interface CreateRefundPayoutRequest {
  readonly actor: VerifiedActor;
  readonly refundTransactionId: string;
  readonly requestId: string;
  readonly lookupVerificationId?: string;
}
export interface RefreshRefundPayoutRequest {
  readonly actor: VerifiedActor;
  readonly payoutId: string;
}
/** payout-wallet-and-reconcile: read-only PayOS payout wallet. */
export interface GetPayoutWalletBalanceRequest {
  readonly actor: VerifiedActor;
}
export interface PayoutWalletBalance {
  readonly configured: boolean;
  readonly enabled: boolean;
  readonly balance?: number;
  readonly currency?: string;
  readonly accountName?: string;
  readonly accountLast4?: string;
  readonly checkedAt: string;
}
export const REFUND_PAYOUT_LIST_STATUSES = [
  'SUBMITTING',
  'PROCESSING',
  'UNKNOWN',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'REJECTED',
  'REVERSED',
] as const;
export const REFUND_PAYOUT_LIST_MAX_LIMIT = 50;
export interface ListRefundPayoutsRequest {
  readonly actor: VerifiedActor;
  /** Empty: the unresolved ones (SUBMITTING, PROCESSING, UNKNOWN). */
  readonly statuses?: readonly string[];
  readonly page: number;
  readonly limit: number;
}
export interface ListRefundPayoutsResponse {
  readonly items?: RefundPayoutView[];
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly unresolvedCount: number;
}
export interface RefundPayoutDestination {
  readonly sourceTransactionId: string;
  readonly selection: string;
  readonly bankBin: string;
  readonly bankName: string;
  readonly accountLast4: string;
  readonly payerName?: string;
  readonly confirmationNote?: string;
}
export interface RefundPayoutLookup {
  readonly mode: string;
  readonly provider?: string;
  readonly verificationId?: string;
  readonly accountName?: string;
  readonly nameMatches?: boolean;
  readonly expiresAt?: string;
  readonly errorCode?: string;
}
export interface RefundPayoutBalance {
  readonly balance: number;
  readonly currency: string;
  readonly sufficient: boolean;
}
export interface RefundPayoutFee {
  readonly estimatedFee?: number;
  readonly errorCode?: string;
}
export interface RefundPayoutView {
  readonly payoutId: string;
  readonly refundTransactionId: string;
  readonly refundStatus: string;
  readonly sourceTransactionId: string;
  readonly referenceId: string;
  readonly providerPayoutId?: string;
  readonly amount: number;
  readonly currency: string;
  readonly estimatedFee?: number;
  readonly toBin: string;
  readonly accountLast4: string;
  readonly recipientName?: string;
  readonly lookupVerified: boolean;
  readonly status: string;
  readonly approvalState?: string;
  readonly errorCode?: string;
  readonly bankReference?: string;
  readonly requestedByUserId: string;
  readonly attentionReason?: string;
  readonly nextCheckAt?: string;
  readonly submittedAt?: string;
  readonly completedAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** payout-wallet-and-reconcile: the refund's order or claim, and the bank short name. */
  readonly orderId?: string;
  readonly claimId?: string;
  readonly bankName?: string;
}
export interface RefundPayoutPreview {
  readonly refundTransactionId: string;
  readonly refundStatus: string;
  readonly amount: number;
  readonly currency: string;
  readonly payoutEnabled: boolean;
  readonly canSubmit: boolean;
  readonly blockers: readonly string[];
  readonly refundableAmount: number;
  readonly destination?: RefundPayoutDestination;
  readonly lookup: RefundPayoutLookup;
  readonly balance?: RefundPayoutBalance;
  readonly fee?: RefundPayoutFee;
  readonly latestPayout?: RefundPayoutView;
}
