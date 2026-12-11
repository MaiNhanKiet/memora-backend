import type {
  FulfillmentModeChange,
  OrderCancellationSummary,
} from '@app/contracts';
import type { AdminOrderEvent, RingItemSummary } from '@app/contracts';
import type { RingItemVersionGemstoneContent } from './ring-item-version-revision';
import type { FinalQuoteMaintenancePlan } from '../domain/final-quote-maintenance-plan';

export const ORDERING_REPOSITORY = Symbol('ORDERING_REPOSITORY');

export interface RingItemReviewTransitionInput {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  /** Statuses the version may be in before the transition. */
  readonly from: readonly string[];
  readonly to:
    | 'DRAFT'
    | 'READY_FOR_REVIEW'
    | 'SUBMITTED'
    | 'IN_REVIEW'
    | 'MANAGER_APPROVED'
    | 'CHANGES_REQUESTED';
}

export interface OrderingDraftRecord {
  readonly id: string;
  readonly cartId?: string;
  readonly ownerUserId?: string;
  readonly guestSessionId?: string;
  readonly cartOwnerUserId?: string;
  readonly cartGuestSessionId?: string;
  readonly templateVariantId: string;
  readonly templateCode: string;
  readonly templateName: string;
  readonly materialName: string;
  readonly targetSize: number;
  readonly personalizationPackage: string;
  readonly memoryEnabled: boolean;
  readonly gemstoneConfigJson: unknown;
  readonly estimatedPrice: number;
  readonly updatedAt: Date;
}

export type AllNoneFinalQuoteReason =
  'CERTIFIED_STONE_UNAVAILABLE' | 'PRICE_UNAVAILABLE' | 'STOCK_UNAVAILABLE';

export type AllNoneFinalQuoteOutcome =
  | {
      readonly status: 'CONFIRMED';
      readonly quoteId: string;
      readonly confirmationId: string;
      readonly nextOrderStatus: string;
      readonly totalAmount: number;
    }
  | {
      readonly status: 'PENDING_MANAGER';
      readonly reason: AllNoneFinalQuoteReason;
    };

export interface CreateOrderTransactionInput {
  /** Idempotency key; stored as the order id. */
  readonly requestId?: string;
  readonly ownerCustomerIdentityId: string;
  readonly guestEmail?: string;
  readonly guestPhone?: string;
  readonly createdFromCartId?: string;
  readonly status: string;
  readonly sourcePlanMode: string;
  readonly preP1NoticeVersion?: string;
  readonly privacyNoticeAcknowledgedAt?: Date;
  readonly p1NonrefundAcknowledgedAt?: Date;
  readonly preP1EvidenceJson?: Record<string, unknown>;
  readonly fulfillmentMode: string;
  readonly recipientName: string;
  readonly recipientPhone: string;
  readonly recipientEmail: string;
  readonly deliveryAddressJson: Record<string, unknown>;
  readonly selectedDrafts: readonly OrderingDraftRecord[];
  /** Total the customer saw; a different re-priced total throws 409 PRICE_CHANGED:<total>. */
  readonly expectedTotal: number;
  /** All-NONE checkout: issue and confirm the Final Quote in the same transaction. */
  readonly autoFinalQuote?: { readonly expectedTotal: number };
}

export interface CreateOrderTransactionResult {
  readonly orderId: string;
  readonly orderNo: string;
  readonly status: string;
  readonly sourcePlanMode: string;
  readonly createdAt: Date;
  readonly itemsCount: number;
  readonly totalAmount: number;
  readonly items: RingItemSummary[];
  /** Set when the request asked for the All-NONE Final Quote at checkout. */
  readonly finalQuote?: AllNoneFinalQuoteOutcome;
}

/** An order already created for a request id, with the fields used to compare payloads. */
export interface CreatedOrderReplayRecord {
  readonly ownerCustomerIdentityId: string;
  readonly fulfillmentMode?: string;
  readonly recipientName?: string;
  readonly recipientPhone?: string;
  readonly recipientEmail?: string;
  readonly deliveryAddressJson?: unknown;
  readonly sourcePlanMode: string;
  readonly sourceDraftIds: readonly string[];
  readonly result: CreateOrderTransactionResult;
}

export interface OrderingQuoteSummaryRecord {
  readonly id: string;
  readonly quoteNo: string;
  readonly quoteType: string;
  readonly subtotalAmount: number;
  readonly deliveryAmount: number;
  readonly adjustmentAmount: number;
  readonly totalAmount: number;
  readonly currency: string;
  readonly status: string;
  readonly validUntil?: Date;
  /** When the customer accepted (confirmed) this quote; absent until then. */
  readonly acceptedAt?: Date;
}

export interface OrderingListItemRecord {
  cancellationRequest?: OrderCancellationSummary;
  fulfillmentMode?: string;
  readonly id: string;
  readonly orderNo: string;
  readonly status: string;
  readonly sourcePlanMode: string;
  readonly ownerCustomerIdentityId: string;
  readonly recipientName?: string;
  readonly recipientPhone?: string;
  readonly recipientEmail?: string;
  readonly ringItemsCount: number;
  readonly currentQuote?: OrderingQuoteSummaryRecord;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  /** order-list-actions (admin list only). */
  readonly attentionReason?: string;
  readonly cancellationOpen?: boolean;
  /** confirm-refund-queue (admin list only). */
  readonly refundAwaitingConfirmation?: boolean;
  readonly paidAmount?: number;
}

export interface OrderingRingItemCurrentVersionRecord {
  readonly id: string;
  readonly ringItemId: string;
  readonly versionNo: number;
  readonly status: string;
  readonly revisionKind: string;
  readonly personalizationPackage: string;
  readonly submittedAt?: Date;
  readonly customerConfirmedAt?: Date;
}

export interface OrderingRingItemRecord {
  readonly id: string;
  readonly itemNo: number;
  readonly sourceRingDesignDraftId: string;
  readonly currentVersionId?: string;
  readonly versionNo: number;
  readonly templateVariantId: string;
  readonly templateCode: string;
  readonly templateName: string;
  readonly materialName: string;
  readonly targetSize: number;
  readonly personalizationPackage: string;
  readonly memoryEnabled: boolean;
  readonly currentVersion?: OrderingRingItemCurrentVersionRecord;
}

export interface OrderingDetailRecord {
  cancellationRequest?: OrderCancellationSummary;
  /** B1: set once Operations switched a home delivery to Store pickup. */
  fulfillmentModeChange?: FulfillmentModeChange;
  readonly id: string;
  readonly orderNo: string;
  readonly status: string;
  readonly sourcePlanMode: string;
  readonly fulfillmentMode?: string;
  readonly ownerCustomerIdentityId: string;
  readonly guestEmail?: string;
  readonly guestPhone?: string;
  readonly guestEmailVerifiedAt?: Date;
  readonly recipientName?: string;
  readonly recipientPhone?: string;
  readonly recipientEmail?: string;
  readonly deliveryAddressJson?: unknown;
  readonly preP1EvidenceJson?: unknown;
  readonly privacyNoticeAcknowledgedAt?: Date;
  readonly cancelledAt?: Date;
  readonly cancellationReason?: string;
  readonly paymentAttentionReason?: string;
  /** True while the payment action worker has a run scheduled (orders.payment_action_run_at). */
  readonly paymentActionScheduled?: boolean;
  /** orders.payment_action_retry_count. */
  readonly paymentActionRetryCount?: number;
  readonly currentQuoteId?: string;
  readonly currentQuote?: OrderingQuoteSummaryRecord;
  readonly ringItems: readonly OrderingRingItemRecord[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OrderingGemstoneDetailRecord {
  readonly slotNumber: number;
  readonly gemstoneSlotId: string;
  readonly gemstoneOptionId: string;
  readonly gemstoneType: string;
  readonly gemstoneName: string;
  readonly shape: string;
  readonly caratWeight: number;
  readonly color: string;
  readonly clarity: string;
  readonly optionName: string;
  readonly certifiedGemstoneId?: string;
  readonly certificateNumber?: string;
}

export interface OrderingRingItemDetailRecord extends OrderingRingItemRecord {
  readonly orderId: string;
  readonly maintenancePlan?: string;
  readonly gemstones: readonly OrderingGemstoneDetailRecord[];
  readonly replacementProofConfirmationId?: string;
  readonly createdAt: Date;
}

export interface OrderingRingItemVersionRecord {
  readonly id: string;
  readonly versionNo: number;
  readonly status: string;
  readonly targetSize: number;
  readonly personalizationPackage: string;
  readonly memoryEnabled: boolean;
  readonly changeReason?: string;
  readonly templateVariantId: string;
  readonly templateCode: string;
  readonly templateName: string;
  readonly materialName: string;
  readonly gemstones: readonly OrderingGemstoneDetailRecord[];
  readonly createdAt: Date;
  readonly revisionKind: string;
  readonly submittedAt?: Date;
  readonly customerConfirmedAt?: Date;
  readonly parentVersionId?: string;
}

export interface OrderingQuoteLineGemstoneRecord {
  readonly slotNumber?: number;
  readonly gemstoneOptionId: string;
  readonly optionName: string;
  readonly certifiedGemstoneId?: string;
  readonly certificateNumber?: string;
  readonly slotNumbers: readonly number[];
}

export interface OrderingQuoteItemRecord {
  readonly id: string;
  readonly ringItemId?: string;
  readonly componentType: string;
  readonly description?: string;
  readonly quantity: number;
  readonly unitAmount: number;
  readonly lineAmount: number;
  readonly priceSourceType: string;
  readonly maintenancePlan?: FinalQuoteMaintenancePlan;
  readonly gemstone?: OrderingQuoteLineGemstoneRecord;
}

export interface OrderingQuoteRecord {
  readonly id: string;
  readonly quoteNo: string;
  readonly quoteType: string;
  readonly versionNo: number;
  readonly status: string;
  readonly subtotalAmount: number;
  readonly deliveryAmount: number;
  readonly adjustmentAmount: number;
  readonly totalAmount: number;
  readonly currency: string;
  readonly createdAt: Date;
  readonly validUntil?: Date;
  readonly issuedAt?: Date;
  readonly acceptedAt?: Date;
  readonly rejectionReason?: string;
  readonly rejectedAt?: Date;
  readonly rejectedByCustomerIdentityId?: string;
  /** Only on the current claim service quote. */
  readonly claimPayment?: {
    readonly paidAmount: number;
    readonly carriedOverAmount: number;
    readonly amountDue: number;
    readonly pendingRefundAmount: number;
  };
  readonly items: readonly OrderingQuoteItemRecord[];
}

export interface OrderingClaimQuotePaymentRecord {
  readonly quoteId: string;
  /** UNPAID | PENDING | PAID | REFUNDED */
  readonly paymentStatus: string;
  readonly paidAmount: number;
  readonly refundedAmount: number;
  readonly pendingAmount: number;
}

export interface OrderingPersonalizationContextRecord {
  readonly id: string;
  readonly ownerCustomerIdentityId: string;
  readonly status: string;
  readonly sourcePlanMode: string;
  readonly p1Paid: boolean;
  readonly ringItems: readonly {
    readonly ringItemId: string;
    readonly itemNo: number;
    readonly currentVersionId: string;
    readonly personalizationPackage: string;
    readonly versionStatus: string;
    readonly versionNo?: number;
    readonly revisionKind?: string;
    readonly customerConfirmedAt?: string;
    readonly templateVariantId?: string;
    readonly ringTemplateId?: string;
    readonly templateCode?: string;
  }[];
}

export interface OrderingFinalConfirmationRecord {
  readonly id: string;
  readonly orderId: string;
  readonly quoteId: string;
  readonly quoteNo: string;
  readonly quoteTotalAmount: number;
  readonly confirmedByCustomerIdentityId: string;
  readonly status: string;
  readonly confirmedAt: Date;
  readonly invalidatedAt?: Date;
  readonly invalidationReason?: string;
  readonly items: readonly {
    readonly id: string;
    readonly ringItemId: string;
    readonly ringItemVersionId: string;
    readonly versionNo: number;
  }[];
}

export interface OrderingPaymentTransactionRecord {
  readonly id: string;
  readonly quoteId?: string;
  readonly orderId?: string;
  readonly orderNo?: string;
  readonly orderStatus?: string;
  readonly recipientName?: string;
  readonly paymentStage: string;
  readonly transactionType: string;
  readonly amount: number;
  readonly currency: string;
  readonly status: string;
  readonly provider?: string;
  readonly paymentMethod?: string;
  readonly providerOrderCode?: bigint;
  readonly providerTransactionId?: string;
  readonly providerReference?: string;
  readonly relatedTransactionId?: string;
  readonly requestedAt: Date;
  readonly completedAt?: Date;
  readonly failedAt?: Date;
  readonly failureReason?: string;
  readonly expiresAt?: Date;
  readonly receiptNo?: string;
  readonly receiptIssuedAt?: Date;
  readonly metadataJson?: unknown;
}

export interface OrderingRepository {
  findDraftsByIds(draftIds: readonly string[]): Promise<OrderingDraftRecord[]>;
  createOrderTransaction(
    params: CreateOrderTransactionInput,
  ): Promise<CreateOrderTransactionResult>;
  findCreatedOrderByRequestId(
    requestId: string,
  ): Promise<CreatedOrderReplayRecord | undefined>;
  listOrders(
    actorId: string,
    guestSessionId?: string,
    status?: string,
    skip?: number,
    take?: number,
  ): Promise<{ items: OrderingListItemRecord[]; total: number }>;
  findOrderById(
    orderId: string,
    actorId: string,
    guestSessionId?: string,
  ): Promise<OrderingDetailRecord | undefined>;
  findRingItemWithDetails(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestSessionId?: string,
  ): Promise<OrderingRingItemDetailRecord | undefined>;
  qualifiesForMemoryContents(
    ringItemId: string,
    customerIdentityId: string,
  ): Promise<boolean>;
  listAdminOrders(params: {
    orderIds?: string[];
    page?: number;
    limit?: number;
    status?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    needsAction?: string;
    attention?: string;
    cancellationRequested?: boolean;
    sort?: string;
    stage?: string;
  }): Promise<{
    items: OrderingListItemRecord[];
    total: number;
    page: number;
    limit: number;
  }>;
  /** order-stage-filter: orders per stage. */
  countAdminOrderStages(): Promise<Record<string, number>>;
  /** order-list-actions: size of each Manager work queue (same conditions as needsAction). */
  countAdminOrderActions(): Promise<Record<string, number>>;
  /** order-list-actions: business events of one order recorded in Commerce, oldest first. */
  listAdminOrderEvents(orderId: string): Promise<AdminOrderEvent[] | undefined>;
  findAdminOrderById(
    orderId: string,
  ): Promise<OrderingDetailRecord | undefined>;
  listRingItemVersions(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestSessionId?: string,
  ): Promise<OrderingRingItemVersionRecord[] | undefined>;
  findCurrentRingItemVersion(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestSessionId?: string,
  ): Promise<
    | {
        id: string;
        status: string;
        targetSize: number;
        memoryEnabled: boolean;
        changeReason?: string;
        gemstones: readonly RingItemVersionGemstoneContent[];
        personalizationPackage: string;
        orderStatus: string;
        customerConfirmedAt?: Date;
      }
    | undefined
  >;
  /** Records the Manager design decision notice in the outbox (same transaction). */
  applyRingItemReviewTransition(input: RingItemReviewTransitionInput): Promise<{
    ringItemVersionId: string;
    status: string;
    /** submitted_at of the reviewed submission (identifies the review round). */
    submittedAt?: Date;
  }>;
  updateCurrentRingItemVersion(
    versionId: string,
    data: {
      targetSize?: number;
      changeReason?: string;
      memoryEnabled?: boolean;
      /** Slot number -> ordinary option (already authorized by the caller, validated in the write). */
      gemstoneSelections?: readonly {
        slotNumber: number;
        gemstoneOptionId: string;
      }[];
    },
    /** Revision the caller saw; checked under a row lock together with the stones. */
    expectedRevision?: string,
  ): Promise<{
    id: string;
    versionNo: number;
    status: string;
    targetSize: number;
    memoryEnabled: boolean;
    changeReason?: string;
    createdAt: Date;
    /** Revision of the content after the write (size, memory, reason and stones). */
    revision: string;
  }>;
  /**
   * Sets only memory_enabled of the current version `versionId` of `orderId`, whatever its status.
   * Under the order and version row locks the order must still be in `allowedOrderStatuses` with
   * no ACTIVE Final Confirmation (409 MEMORY_CHANGE_LOCKED) and the version still current (409).
   */
  updateCurrentRingItemVersionMemory(input: {
    orderId: string;
    versionId: string;
    memoryEnabled: boolean;
    allowedOrderStatuses: readonly string[];
    expectedRevision?: string;
  }): Promise<{
    id: string;
    versionNo: number;
    status: string;
    targetSize: number;
    memoryEnabled: boolean;
    changeReason?: string;
    createdAt: Date;
    revision: string;
  }>;
  listOrderQuotes(
    orderId: string,
    actorId: string,
    guestSessionId?: string,
  ): Promise<OrderingQuoteRecord[] | undefined>;
  findOrderPersonalizationContext(
    orderId: string,
  ): Promise<OrderingPersonalizationContextRecord | undefined>;
  /** Records ORDER_CANCELLED in the outbox (same transaction). */
  cancelOrder(
    orderId: string,
    reason?: string,
  ): Promise<{
    id: string;
    status: string;
    cancelledAt?: Date;
    cancellationReason?: string;
  }>;
  previewFinalQuote(
    orderId: string,
  ): Promise<import('@app/contracts').PreviewFinalQuoteResponse | undefined>;
  createFinalQuote(params: {
    requestId?: string;
    orderId: string;
    deliveryAmount?: number;
    adjustmentAmount?: number;
    currency?: string;
    validUntil?: string;
    staffUserId?: string;
    items: readonly {
      ringItemId?: string;
      componentType: string;
      description?: string;
      quantity?: number;
      unitAmount: number;
      lineAmount: number;
      priceSourceType?: string;
    }[];
  }): Promise<OrderingQuoteRecord | undefined>;
  findQuoteById(
    orderId: string,
    quoteId: string,
  ): Promise<OrderingQuoteRecord | undefined>;
  updateFinalQuote(params: {
    expectedRevision?: string;
    orderId: string;
    quoteId: string;
    deliveryAmount?: number;
    adjustmentAmount?: number;
    validUntil?: string;
    staffUserId?: string;
    items?: readonly {
      id?: string;
      ringItemId?: string;
      componentType: string;
      description?: string;
      quantity?: number;
      unitAmount: number;
      lineAmount: number;
      priceSourceType?: string;
    }[];
  }): Promise<OrderingQuoteRecord>;
  /** Records FINAL_QUOTE_READY in the outbox (same transaction). */
  publishFinalQuote(
    orderId: string,
    quoteId: string,
    expectedRevision?: string,
  ): Promise<OrderingQuoteRecord>;
  confirmFinalQuote(
    orderId: string,
    quoteId: string,
    actorId: string,
  ): Promise<OrderingFinalConfirmationRecord & { nextOrderStatus: string }>;
  rejectFinalQuote(
    orderId: string,
    quoteId: string,
    reason: string,
    customerIdentityId: string,
  ): Promise<string>;
  findFinalConfirmations(
    orderId: string,
  ): Promise<OrderingFinalConfirmationRecord[]>;
  findOrderPayments(
    orderId: string,
  ): Promise<OrderingPaymentTransactionRecord[]>;
  findOrderPaymentById(
    orderId: string,
    transactionId: string,
  ): Promise<OrderingPaymentTransactionRecord | undefined>;
  findPaymentTransactionById(
    transactionId: string,
  ): Promise<OrderingPaymentTransactionRecord | undefined>;
  createRefundRequest(params: {
    transactionId: string;
    refundAmount: number;
    reason: string;
    notes?: string;
    staffUserId?: string;
    returnReceipt?: {
      claimId: string;
      orderId: string;
      ringItemId: string;
      maintenancePlanUsed?: boolean;
      /** C3: another open claim holds a plan use; only the refund suggestion reads it. */
      maintenancePlanReserved?: boolean;
      receiptId: string;
    };
    /** C3: source payment whose payer receives the refund (Store staff choice). */
    refundDestination?: {
      sourceTransactionId: string;
      confirmationNote: string;
    };
  }): Promise<OrderingPaymentTransactionRecord | undefined>;
  getReturnRefundLimit(
    transactionId: string,
    receipt: NonNullable<
      Parameters<OrderingRepository['createRefundRequest']>[0]['returnReceipt']
    >,
  ): Promise<import('@app/contracts').ReturnRefundLimit | undefined>;
  findClaimQuotes(claimId: string): Promise<OrderingQuoteRecord[]>;
  /** Payment status per service quote of a claim (staff read). */
  findClaimQuotePayments(
    claimId: string,
  ): Promise<readonly OrderingClaimQuotePaymentRecord[]>;
  /** Service-fee PayOS payment attempts of a claim, newest first. Read-only. */
  findClaimServiceFeePayments(
    claimId: string,
  ): Promise<readonly OrderingPaymentTransactionRecord[]>;
  findClaimQuoteById(
    claimId: string,
    quoteId: string,
  ): Promise<OrderingQuoteRecord | undefined>;
  acceptClaimQuote(params: {
    decisionEventId: string;
    claimId: string;
    quoteId: string;
    customerIdentityId: string;
  }): Promise<OrderingQuoteRecord>;
  beginClaimPaymentAttempt(params: {
    decisionEventId: string;
    claimId: string;
    expectedQuoteId: string;
    expectedAmountDue?: number;
    providerOrderCode: bigint;
  }): Promise<{
    transaction: OrderingPaymentTransactionRecord;
    created: boolean;
    superseded?: boolean;
    reusable: boolean;
    quoteNo: string;
  }>;
  closeClaimPaymentAttempt(
    transactionId: string,
    status: 'EXPIRED' | 'CANCELLED' | 'FAILED',
    failureReason?: string,
  ): Promise<void>;
  beginOrderPaymentAttempt(params: {
    orderId: string;
    paymentStage?: string;
    expectedQuoteId?: string;
    expectedAmountDue?: number;
    providerOrderCode: bigint;
    redelivery?: { id: string; amountDue: number };
  }): Promise<{
    transaction: OrderingPaymentTransactionRecord;
    created: boolean;
  }>;
  findSupersededOrderPaymentAttempts(
    orderId: string,
  ): Promise<OrderingPaymentTransactionRecord[]>;
  closeSupersededOrderPaymentAttempt(transactionId: string): Promise<void>;
  closeExpiredRedeliveryFee(transactionId: string): Promise<void>;
  saveOrderPaymentLink(
    transactionId: string,
    metadata: Record<string, string>,
    claimQuote?: { claimId: string; quoteId: string; decisionEventId: string },
  ): Promise<{
    transaction: OrderingPaymentTransactionRecord;
    supersededQuote: boolean;
  }>;
  findTransactionByOrderCode(
    orderCode: bigint,
  ): Promise<OrderingPaymentTransactionRecord | undefined>;
  /** Records PAYMENT_SUCCEEDED in the outbox on the first move into SUCCEEDED (same transaction). */
  markPaymentTransactionSucceeded(params: {
    transactionId: string;
    providerTransactionId?: string;
    providerReference?: string;
    completedAt: Date;
    paidAt?: Date;
    paymentTimeSource?: 'PAYOS_WEBHOOK' | 'PAYOS_LOOKUP';
    retryPaymentAction?: boolean;
  }): Promise<{
    transaction: OrderingPaymentTransactionRecord;
    applied: boolean;
  }>;
}
