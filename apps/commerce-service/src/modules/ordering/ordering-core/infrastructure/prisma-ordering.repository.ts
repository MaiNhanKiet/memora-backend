import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  CUSTOMER_NOTIFIER,
  paymentStageLabel,
  type CustomerNotifier,
} from '../application/customer-notifier.port';
import type {
  CreateOrderTransactionInput,
  CreateOrderTransactionResult,
  OrderingDetailRecord,
  OrderingDraftRecord,
  OrderingFinalConfirmationRecord,
  CreatedOrderReplayRecord,
  OrderingListItemRecord,
  OrderingPaymentTransactionRecord,
  OrderingPersonalizationContextRecord,
  OrderingQuoteRecord,
  OrderingRepository,
  RingItemReviewTransitionInput,
  OrderingRingItemDetailRecord,
  OrderingRingItemVersionRecord,
} from '../application/ordering.repository';
import { PrismaOrderingOrdersDelegate } from './prisma-ordering-orders.delegate';
import { PrismaOrderingPaymentsDelegate } from './prisma-ordering-payments.delegate';
import { PrismaOrderingQuotesDelegate } from './prisma-ordering-quotes.delegate';
import { PrismaOrderingRingItemsDelegate } from './prisma-ordering-ring-items.delegate';

@Injectable()
export class PrismaOrderingRepository implements OrderingRepository {
  private readonly orders: PrismaOrderingOrdersDelegate;
  private readonly ringItems: PrismaOrderingRingItemsDelegate;
  private readonly quotes: PrismaOrderingQuotesDelegate;
  private readonly payments: PrismaOrderingPaymentsDelegate;

  constructor(
    prisma: PrismaService,
    @Inject(CUSTOMER_NOTIFIER) private readonly notifier: CustomerNotifier,
  ) {
    this.orders = new PrismaOrderingOrdersDelegate(prisma);
    this.ringItems = new PrismaOrderingRingItemsDelegate(prisma);
    this.quotes = new PrismaOrderingQuotesDelegate(prisma);
    this.payments = new PrismaOrderingPaymentsDelegate(prisma);
  }

  findDraftsByIds(draftIds: readonly string[]): Promise<OrderingDraftRecord[]> {
    return this.orders.findDraftsByIds(draftIds);
  }

  createOrderTransaction(
    params: CreateOrderTransactionInput,
  ): Promise<CreateOrderTransactionResult> {
    return this.orders.createOrderTransaction(params);
  }

  findCreatedOrderByRequestId(
    requestId: string,
  ): Promise<CreatedOrderReplayRecord | undefined> {
    return this.orders.findCreatedOrderByRequestId(requestId);
  }

  listOrders(
    actorId: string,
    guestEmail?: string,
    status?: string,
    skip = 0,
    take = 20,
  ): Promise<{ items: OrderingListItemRecord[]; total: number }> {
    return this.orders.listOrders(actorId, guestEmail, status, skip, take);
  }

  findOrderById(
    orderId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<OrderingDetailRecord | undefined> {
    return this.orders.findOrderById(orderId, actorId, guestEmail);
  }

  findRingItemWithDetails(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<OrderingRingItemDetailRecord | undefined> {
    return this.ringItems.findRingItemWithDetails(
      orderId,
      ringItemId,
      actorId,
      guestEmail,
    );
  }

  listAdminOrders(params: {
    orderIds?: string[];
    page?: number;
    limit?: number;
    status?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
  }): Promise<{
    items: OrderingListItemRecord[];
    total: number;
    page: number;
    limit: number;
  }> {
    return this.orders.listAdminOrders(params);
  }

  findAdminOrderById(
    orderId: string,
  ): Promise<OrderingDetailRecord | undefined> {
    return this.orders.findAdminOrderById(orderId);
  }

  updateOrderStatus(params: {
    orderId: string;
    targetStatus: string;
    reason?: string;
  }): Promise<{
    id: string;
    orderNo: string;
    status: string;
    updatedAt: Date;
  }> {
    return this.orders.updateOrderStatus(params);
  }

  listRingItemVersions(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<OrderingRingItemVersionRecord[] | undefined> {
    return this.ringItems.listRingItemVersions(
      orderId,
      ringItemId,
      actorId,
      guestEmail,
    );
  }

  findCurrentRingItemVersion(
    orderId: string,
    ringItemId: string,
    actorId: string,
    guestEmail?: string,
  ) {
    return this.ringItems.findCurrentRingItemVersion(
      orderId,
      ringItemId,
      actorId,
      guestEmail,
    );
  }

  applyRingItemReviewTransition(input: RingItemReviewTransitionInput) {
    return this.ringItems.applyRingItemReviewTransition(input);
  }

  updateCurrentRingItemVersion(
    versionId: string,
    data: {
      targetSize?: number;
      changeReason?: string;
      memoryEnabled?: boolean;
      gemstoneSelections?: readonly {
        slotNumber: number;
        gemstoneOptionId: string;
      }[];
    },
    expectedRevision?: string,
  ) {
    return this.ringItems.updateCurrentRingItemVersion(
      versionId,
      data,
      expectedRevision,
    );
  }

  updateCurrentRingItemVersionMemory(input: {
    orderId: string;
    versionId: string;
    memoryEnabled: boolean;
    allowedOrderStatuses: readonly string[];
    expectedRevision?: string;
  }) {
    return this.ringItems.updateCurrentRingItemVersionMemory(input);
  }

  listOrderQuotes(
    orderId: string,
    actorId: string,
    guestEmail?: string,
  ): Promise<OrderingQuoteRecord[] | undefined> {
    return this.quotes.listOrderQuotes(orderId, actorId, guestEmail);
  }

  findOrderPersonalizationContext(
    orderId: string,
  ): Promise<OrderingPersonalizationContextRecord | undefined> {
    return this.orders.findOrderPersonalizationContext(orderId);
  }

  qualifiesForMemoryContents(
    ringItemId: string,
    customerIdentityId: string,
  ): Promise<boolean> {
    return this.orders.qualifiesForMemoryContents(
      ringItemId,
      customerIdentityId,
    );
  }

  cancelOrder(
    orderId: string,
    reason?: string,
  ): Promise<{
    id: string;
    status: string;
    cancelledAt?: Date;
    cancellationReason?: string;
  }> {
    return this.orders.cancelOrder(orderId, reason);
  }

  previewFinalQuote(orderId: string) {
    return this.quotes.previewFinalQuote(orderId);
  }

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
  }): Promise<OrderingQuoteRecord | undefined> {
    return this.quotes.createFinalQuote(params);
  }

  findQuoteById(
    orderId: string,
    quoteId: string,
  ): Promise<OrderingQuoteRecord | undefined> {
    return this.quotes.findQuoteById(orderId, quoteId);
  }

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
  }): Promise<OrderingQuoteRecord> {
    return this.quotes.updateFinalQuote(params);
  }

  publishFinalQuote(
    orderId: string,
    quoteId: string,
    expectedRevision?: string,
  ): Promise<OrderingQuoteRecord> {
    return this.quotes.publishFinalQuote(orderId, quoteId, expectedRevision);
  }

  confirmFinalQuote(
    orderId: string,
    quoteId: string,
    customerIdentityId: string,
  ): Promise<OrderingFinalConfirmationRecord & { nextOrderStatus: string }> {
    return this.quotes.confirmFinalQuote(orderId, quoteId, customerIdentityId);
  }

  rejectFinalQuote(
    orderId: string,
    quoteId: string,
    reason: string,
    customerIdentityId: string,
  ): Promise<string> {
    return this.quotes.rejectFinalQuote(
      orderId,
      quoteId,
      reason,
      customerIdentityId,
    );
  }

  findFinalConfirmations(
    orderId: string,
  ): Promise<OrderingFinalConfirmationRecord[]> {
    return this.quotes.findFinalConfirmations(orderId);
  }

  findOrderPayments(
    orderId: string,
  ): Promise<OrderingPaymentTransactionRecord[]> {
    return this.payments.findOrderPayments(orderId);
  }

  findOrderPaymentById(
    orderId: string,
    transactionId: string,
  ): Promise<OrderingPaymentTransactionRecord | undefined> {
    return this.payments.findOrderPaymentById(orderId, transactionId);
  }

  findPaymentTransactionById(
    transactionId: string,
  ): Promise<OrderingPaymentTransactionRecord | undefined> {
    return this.payments.findPaymentTransactionById(transactionId);
  }

  createRefundRequest(
    params: Parameters<OrderingRepository['createRefundRequest']>[0],
  ) {
    return this.payments.createRefundRequest(params);
  }

  getReturnRefundLimit(
    ...params: Parameters<OrderingRepository['getReturnRefundLimit']>
  ) {
    return this.payments.getReturnRefundLimit(...params);
  }

  findClaimQuotes(claimId: string): Promise<OrderingQuoteRecord[]> {
    return this.quotes.findClaimQuotes(claimId);
  }

  findClaimQuotePayments(claimId: string) {
    return this.quotes.findClaimQuotePayments(claimId);
  }

  findClaimServiceFeePayments(claimId: string) {
    return this.payments.findClaimServiceFeePayments(claimId);
  }

  findClaimQuoteById(
    claimId: string,
    quoteId: string,
  ): Promise<OrderingQuoteRecord | undefined> {
    return this.quotes.findClaimQuoteById(claimId, quoteId);
  }

  acceptClaimQuote(
    params: Parameters<OrderingRepository['acceptClaimQuote']>[0],
  ) {
    return this.quotes.acceptClaimQuote(params);
  }

  beginClaimPaymentAttempt(
    params: Parameters<OrderingRepository['beginClaimPaymentAttempt']>[0],
  ) {
    return this.payments.beginClaimPaymentAttempt(params);
  }

  closeClaimPaymentAttempt(
    transactionId: string,
    status: 'EXPIRED' | 'CANCELLED' | 'FAILED',
    failureReason?: string,
  ) {
    return this.payments.closeClaimPaymentAttempt(
      transactionId,
      status,
      failureReason,
    );
  }

  beginOrderPaymentAttempt(
    params: Parameters<OrderingRepository['beginOrderPaymentAttempt']>[0],
  ): ReturnType<OrderingRepository['beginOrderPaymentAttempt']> {
    return this.payments.beginOrderPaymentAttempt(params);
  }

  closeExpiredRedeliveryFee(transactionId: string) {
    return this.payments.closeExpiredRedeliveryFee(transactionId);
  }

  findSupersededOrderPaymentAttempts(orderId: string) {
    return this.payments.findSupersededOrderPaymentAttempts(orderId);
  }

  closeSupersededOrderPaymentAttempt(transactionId: string) {
    return this.payments.closeSupersededOrderPaymentAttempt(transactionId);
  }

  saveOrderPaymentLink(
    transactionId: string,
    metadata: Record<string, string>,
    claimQuote?: Parameters<OrderingRepository['saveOrderPaymentLink']>[2],
  ): ReturnType<OrderingRepository['saveOrderPaymentLink']> {
    return this.payments.saveOrderPaymentLink(
      transactionId,
      metadata,
      claimQuote,
    );
  }

  findTransactionByOrderCode(
    orderCode: bigint,
  ): Promise<OrderingPaymentTransactionRecord | undefined> {
    return this.payments.findTransactionByOrderCode(orderCode);
  }

  async markPaymentTransactionSucceeded(
    params: Parameters<
      OrderingRepository['markPaymentTransactionSucceeded']
    >[0],
  ): ReturnType<OrderingRepository['markPaymentTransactionSucceeded']> {
    const result = await this.payments.markPaymentTransactionSucceeded(params);
    // Single choke point of every PayOS success path (webhook, reconcile, workers): the
    // transaction has committed; `applied` is true only for the first move into SUCCEEDED.
    if (result.applied) {
      void this.notifier.notify({
        type: 'PAYMENT_SUCCEEDED',
        eventId: `PAYMENT_SUCCEEDED:${result.transaction.id}`,
        subject: {
          kind: 'PAYMENT_TRANSACTION',
          transactionId: result.transaction.id,
        },
        variables: {
          paymentLabel: paymentStageLabel(result.transaction.paymentStage),
        },
      });
    }
    return result;
  }
}
