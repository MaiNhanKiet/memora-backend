import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../../../generated/legacy/client';
import type { ReturnRefundLimit } from '@app/contracts';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  findCertifiedGemstoneAssignments,
  setCertifiedGemstoneAssignments,
} from '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations';
import type {
  OrderingPaymentTransactionRecord,
  OrderingRepository,
} from '../application/ordering.repository';
import {
  resolveOrderNextPayment,
  resolveP1Deadline,
} from '../application/ordering-state';
import { readP1PaymentTiming } from '../domain/p1-payment-time';
import { suggestReturnRefund } from '../domain/return-refund-suggestion';
import { scheduleOrderPaymentAction } from '../../../shared/order-payment-scheduling/infrastructure/prisma-order-payment-schedule';
import {
  ORDER_WITH_RELATIONS_INCLUDE,
  toOrderDetailRecord,
  toPaymentTransactionRecord,
} from './prisma-ordering.mappers';
import {
  readClaimFeeLedger,
  reserveServiceFeeRefund,
} from './claim-fee-ledger';
import {
  claimQuoteDecisionId,
  lockCurrentServiceQuote,
} from './prisma-ordering-quotes.delegate';
import { enqueueSalesPaymentDocuments } from './prisma-sales-documents.repository';
import { paymentSucceededNotice } from '../application/customer-notifier.port';
import { customerNotificationOutbox } from './prisma-customer-notification-outbox';

type ReturnReceipt = NonNullable<
  Parameters<OrderingRepository['createRefundRequest']>[0]['returnReceipt']
>;

/** The amount due is read under the order or claim lock, so the check cannot race the write. */
function assertExpectedAmountDue(
  expected: number | undefined,
  current: number,
): void {
  if (expected !== undefined && expected !== current) {
    throw new ConflictException(`AMOUNT_DUE_CHANGED:${current}`);
  }
}

export class PrismaOrderingPaymentsDelegate {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async findOrderPayments(
    orderId: string,
  ): Promise<OrderingPaymentTransactionRecord[]> {
    const rows = await this.prisma.payment_transactions.findMany({
      where: { order_id: orderId },
      orderBy: { requested_at: 'desc' },
    });
    return rows.map((p) => toPaymentTransactionRecord(p));
  }

  async findOrderPaymentById(
    orderId: string,
    transactionId: string,
  ): Promise<OrderingPaymentTransactionRecord | undefined> {
    const row = await this.prisma.payment_transactions.findFirst({
      where: { id: transactionId, order_id: orderId },
    });
    return row ? toPaymentTransactionRecord(row) : undefined;
  }

  async findPaymentTransactionById(
    transactionId: string,
  ): Promise<OrderingPaymentTransactionRecord | undefined> {
    const row = await this.prisma.payment_transactions.findUnique({
      where: { id: transactionId },
      include: { orders: true, quotes: true },
    });
    return row ? toPaymentTransactionRecord(row) : undefined;
  }

  async createRefundRequest(
    params: Parameters<OrderingRepository['createRefundRequest']>[0],
  ): Promise<OrderingPaymentTransactionRecord | undefined> {
    const amount = new Prisma.Decimal(params.refundAmount);
    if (!amount.isFinite() || !amount.gt(0) || amount.decimalPlaces() > 2) {
      throw new BadRequestException(
        'Refund amount must be positive with at most two decimal places',
      );
    }
    const refund = await this.prisma.$transaction(async (tx) => {
      // Use the same order-before-payment lock order as payment settlement.
      await tx.$queryRaw`
        SELECT id, status, current_quote_id FROM ordering.orders WHERE id = (
          SELECT order_id FROM ordering.payment_transactions WHERE id = ${params.transactionId}::uuid
        ) FOR NO KEY UPDATE
      `;
      await tx.$queryRaw`
        SELECT id FROM ordering.payment_transactions
        WHERE id = ${params.transactionId}::uuid FOR NO KEY UPDATE
      `;

      const receipt = params.returnReceipt;
      const context = await this.loadRefundPayment(
        tx,
        params.transactionId,
        receipt,
      );
      if (!context) return undefined;
      const { original, order, refundable, unattributedRefunds } = context;
      if (amount.gt(refundable)) {
        throw new ConflictException(
          'Refund amount exceeds the remaining refundable payment amount',
        );
      }

      const returnCalculation = receipt
        ? await this.prepareRingRefund(
            tx,
            receipt,
            order.current_quote_id,
            original.id,
            original.currency,
            unattributedRefunds,
            amount,
          )
        : undefined;
      const allocations = returnCalculation?.allocations ?? [];
      const destination = params.refundDestination;
      if (
        destination &&
        !(await tx.payment_transactions.findFirst({
          where: {
            id: destination.sourceTransactionId,
            order_id: original.order_id,
            claim_id: null,
            transaction_type: 'PAYMENT',
            status: 'SUCCEEDED',
            provider: 'PAYOS',
          },
          select: { id: true },
        }))
      )
        throw new BadRequestException(
          'REFUND_DESTINATION_INVALID: choose a succeeded PayOS payment of this order',
        );
      const refund = await tx.payment_transactions.create({
        data: {
          order_id: original.order_id,
          claim_id: receipt?.claimId,
          related_transaction_id: original.id,
          transaction_type: 'REFUND',
          payment_stage: original.payment_stage,
          payment_method: original.payment_method,
          provider: original.provider,
          amount,
          currency: original.currency,
          status: 'PENDING',
          recorded_by_user_id: params.staffUserId ?? null,
          metadata_json: {
            reason: params.reason,
            ...(returnCalculation && {
              expectedRingRefundTotal:
                returnCalculation.expectedTotal.toString(),
              returnReceiptId: receipt?.receiptId,
            }),
            notes: params.notes ?? null,
            originalProviderTransactionId:
              original.provider_transaction_id ?? null,
            ...(destination && {
              refundDestination: {
                sourceTransactionId: destination.sourceTransactionId,
                chosenBy: 'STAFF',
                chosenByUserId: params.staffUserId ?? null,
                confirmationNote: destination.confirmationNote,
                chosenAt: new Date().toISOString(),
              },
            }),
          },
        },
      });
      if (allocations.length) {
        await tx.payment_item_allocations.createMany({
          data: allocations.map((allocation) => ({
            ...allocation,
            payment_transaction_id: refund.id,
          })),
        });
      }
      return refund;
    });

    return refund ? toPaymentTransactionRecord(refund) : undefined;
  }

  getReturnRefundLimit(
    transactionId: string,
    receipt: ReturnReceipt,
  ): Promise<ReturnRefundLimit | undefined> {
    return this.prisma.$transaction(
      async (tx) => {
        const context = await this.loadRefundPayment(
          tx,
          transactionId,
          receipt,
        );
        if (!context) return undefined;
        const { original, order, refundable, unattributedRefunds } = context;
        const ring = await this.prepareRingRefund(
          tx,
          receipt,
          order.current_quote_id,
          original.id,
          original.currency,
          unattributedRefunds,
        );
        const maximumRefundAmount = Prisma.Decimal.max(
          0,
          Prisma.Decimal.min(refundable, ring.available),
        ).toNumber();
        return {
          transactionId: original.id,
          claimId: receipt.claimId,
          ringItemId: receipt.ringItemId,
          returnReceiptId: receipt.receiptId,
          currency: original.currency,
          maximumRefundAmount,
          // C3: only a suggestion; the Manager may enter any amount up to the cap above.
          ...suggestReturnRefund({
            maximumRefundAmount,
            ...ring.summary,
            planUsed: receipt.maintenancePlanUsed === true,
            planReserved: receipt.maintenancePlanReserved === true,
          }),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  private async loadRefundPayment(
    tx: Prisma.TransactionClient,
    transactionId: string,
    receipt?: ReturnReceipt,
  ) {
    const original = await tx.payment_transactions.findUnique({
      where: { id: transactionId },
      include: {
        orders: { select: { id: true, status: true, current_quote_id: true } },
      },
    });
    if (!original) return undefined;
    if (
      original.transaction_type !== 'PAYMENT' ||
      original.status !== 'SUCCEEDED'
    ) {
      throw new BadRequestException('Only successful payments can be refunded');
    }
    const order = original.orders;
    if (!original.order_id || !order) {
      throw new BadRequestException(
        'This refund route requires an order payment',
      );
    }
    const handedOver =
      order.status === 'COMPLETED' || order.status === 'DELIVERED';
    if (handedOver && !receipt) {
      throw new ConflictException(
        'Refunding a handed-over order requires a verified ring return',
      );
    }
    if (
      receipt &&
      (!handedOver || receipt.orderId !== order.id || original.claim_id)
    ) {
      throw new ConflictException(
        'The return receipt does not match the handed-over order payment',
      );
    }
    const previousRefunds = await tx.payment_transactions.findMany({
      where: {
        related_transaction_id: original.id,
        transaction_type: 'REFUND',
        status: { in: ['PENDING', 'SUCCEEDED'] },
      },
      select: {
        amount: true,
        payment_item_allocations: { select: { allocated_amount: true } },
      },
    });
    let refundable = original.amount;
    let unattributedRefunds = new Prisma.Decimal(0);
    for (const refund of previousRefunds) {
      refundable = refundable.minus(refund.amount);
      const unattributed = refund.payment_item_allocations.reduce(
        (remaining, allocation) => remaining.minus(allocation.allocated_amount),
        refund.amount,
      );
      unattributedRefunds = unattributedRefunds.plus(
        Prisma.Decimal.max(0, unattributed),
      );
    }
    return { original, order, refundable, unattributedRefunds };
  }

  private async prepareRingRefund(
    tx: Prisma.TransactionClient,
    receipt: ReturnReceipt,
    finalQuoteId: string | null,
    originalTransactionId: string,
    currency: string,
    unattributedOriginalRefunds: Prisma.Decimal,
    amount?: Prisma.Decimal,
  ) {
    if (!finalQuoteId)
      throw new ConflictException('A locked Final Quote is required');
    const { orderId, ringItemId, claimId, receiptId } = receipt;
    const confirmation = await tx.final_confirmations.findFirst({
      where: {
        order_id: orderId,
        quote_id: finalQuoteId,
        status: 'ACTIVE',
        final_confirmation_items: { some: { ring_item_id: ringItemId } },
        quotes: {
          order_id: orderId,
          quote_type: 'FINAL',
          status: 'ACCEPTED',
          currency,
        },
      },
      select: { id: true },
    });
    const ring = await tx.ring_items.findFirst({
      where: { id: ringItemId, order_id: orderId },
      select: { id: true },
    });
    if (!confirmation || !ring) {
      throw new ConflictException(
        'The returned ring is not in the locked Final Quote',
      );
    }
    const quote = await tx.quotes.findUniqueOrThrow({
      where: { id: finalQuoteId },
      select: { total_amount: true, delivery_amount: true },
    });
    const lines = await tx.quote_items.findMany({
      where: {
        quote_id: finalQuoteId,
        ring_item_id: { not: null },
        component_type: { not: 'DELIVERY' },
      },
      select: {
        id: true,
        ring_item_id: true,
        line_amount: true,
        component_type: true,
      },
    });
    const rings = await tx.ring_items.findMany({
      where: { order_id: orderId },
      orderBy: [{ item_no: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    const totals = rings.map(({ id }) => ({
      id,
      total: lines
        .filter((line) => line.ring_item_id === id)
        .reduce(
          (sum, line) => sum.plus(line.line_amount),
          new Prisma.Decimal(0),
        ),
    }));
    const gross = totals.reduce(
      (sum, item) => sum.plus(item.total),
      new Prisma.Decimal(0),
    );
    if (!gross.gt(0))
      throw new ConflictException(
        'The locked quote does not have a refundable ring price',
      );
    const adjustment = quote.total_amount
      .minus(quote.delivery_amount)
      .minus(gross);
    let adjustmentLeft = adjustment;
    let share = new Prisma.Decimal(0);
    for (const [index, item] of totals.entries()) {
      const part =
        index === totals.length - 1
          ? adjustmentLeft
          : adjustment.mul(item.total).div(gross).toDecimalPlaces(0);
      if (item.id === ringItemId) share = part;
      adjustmentLeft = adjustmentLeft.minus(part);
    }
    const ringLines = lines.filter((line) => line.ring_item_id === ringItemId);
    const planLines = ringLines
      .filter((line) => line.component_type === 'MAINTENANCE_PLAN')
      .reduce((sum, line) => sum.plus(line.line_amount), new Prisma.Decimal(0));
    const retainedPlan = receipt.maintenancePlanUsed
      ? planLines
      : new Prisma.Decimal(0);
    const quoteAmount = Prisma.Decimal.max(
      0,
      (
        totals.find((item) => item.id === ringItemId)?.total ??
        new Prisma.Decimal(0)
      )
        .plus(share)
        .minus(retainedPlan),
    );
    const credited = await tx.payment_item_allocations.aggregate({
      where: {
        ring_item_id: ringItemId,
        allocation_kind: 'RING_ITEM',
        original_allocation_id: null,
        payment_transactions: {
          order_id: orderId,
          status: 'SUCCEEDED',
          transaction_type: 'PAYMENT',
        },
      },
      _sum: { allocated_amount: true },
    });
    const expectedTotal = Prisma.Decimal.min(
      quoteAmount,
      credited._sum.allocated_amount ?? 0,
    );
    const previousRingRefunds = await tx.payment_item_allocations.aggregate({
      where: {
        ring_item_id: ringItemId,
        allocation_kind: 'RING_ITEM',
        payment_transactions: {
          order_id: orderId,
          transaction_type: 'REFUND',
          status: { in: ['PENDING', 'SUCCEEDED'] },
        },
      },
      _sum: { allocated_amount: true },
    });
    const quoteRemaining = expectedTotal.minus(
      previousRingRefunds._sum.allocated_amount ?? 0,
    );
    if (amount?.gt(quoteRemaining)) {
      throw new ConflictException(
        'Refund exceeds the remaining locked quote amount for this ring',
      );
    }
    const originalAllocations = await tx.payment_item_allocations.findMany({
      where: {
        payment_transaction_id: originalTransactionId,
        ring_item_id: ringItemId,
        allocation_kind: 'RING_ITEM',
        original_allocation_id: null,
      },
      orderBy: { id: 'asc' },
      include: {
        other_payment_item_allocations: {
          where: {
            payment_transactions: {
              transaction_type: 'REFUND',
              status: { in: ['PENDING', 'SUCCEEDED'] },
            },
          },
          select: { allocated_amount: true },
        },
      },
    });

    let unattributed = unattributedOriginalRefunds;
    const sources = originalAllocations.map((source) => {
      const available = Prisma.Decimal.max(
        0,
        source.other_payment_item_allocations.reduce(
          (net, refund) => net.minus(refund.allocated_amount),
          source.allocated_amount,
        ),
      );
      const unknownRefund = Prisma.Decimal.min(available, unattributed);
      unattributed = unattributed.minus(unknownRefund);
      return { source, available: available.minus(unknownRefund) };
    });
    const available = Prisma.Decimal.min(
      quoteRemaining,
      sources.reduce(
        (total, source) => total.plus(source.available),
        new Prisma.Decimal(0),
      ),
    );
    const allocations: Omit<
      Prisma.payment_item_allocationsCreateManyInput,
      'payment_transaction_id'
    >[] = [];
    // C3: the figures the refund-limit read turns into a suggestion.
    const summary = {
      ringAmount: Prisma.Decimal.max(
        0,
        (
          totals.find((item) => item.id === ringItemId)?.total ??
          new Prisma.Decimal(0)
        )
          .plus(share)
          .minus(planLines),
      ).toNumber(),
      maintenancePlanAmount: planLines.toNumber(),
      alreadyRefunded: new Prisma.Decimal(
        previousRingRefunds._sum.allocated_amount ?? 0,
      ).toNumber(),
    };
    if (!amount) return { allocations, expectedTotal, available, summary };
    let remaining = amount;
    for (const { source, available: paidAllocation } of sources) {
      const allocated = Prisma.Decimal.min(remaining, paidAllocation);
      if (allocated.gt(0)) {
        allocations.push({
          ring_item_id: ringItemId,
          original_allocation_id: source.id,
          allocated_amount: allocated,
          allocation_kind: 'RING_ITEM',
          basis_snapshot_json: {
            claimId,
            receiptId,
            finalQuoteId,
            confirmationId: confirmation.id,
            quoteLineIds: ringLines.map(({ id }) => id),
            quoteRingAmount: quoteAmount.toString(),
            originalPaymentBasis: source.basis_snapshot_json,
          },
        });
      }
      remaining = remaining.minus(allocated);
      if (remaining.isZero())
        return { allocations, expectedTotal, available, summary };
    }
    throw new ConflictException(
      'Refund exceeds the remaining paid allocation for this ring',
    );
  }

  async beginOrderPaymentAttempt(
    params: Parameters<OrderingRepository['beginOrderPaymentAttempt']>[0],
  ): ReturnType<OrderingRepository['beginOrderPaymentAttempt']> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM ordering.orders WHERE id = ${params.orderId}::uuid FOR UPDATE
      `;
      const order = await tx.orders.findUnique({
        where: { id: params.orderId },
        include: ORDER_WITH_RELATIONS_INCLUDE,
      });
      if (!order) throw new NotFoundException('Order not found');
      if (
        await tx.order_cancellation_requests.findFirst({
          where: {
            order_id: order.id,
            status: { in: ['PROCESSING', 'REFUND_PENDING'] },
          },
          select: { id: true },
        })
      )
        throw new ConflictException('Order cancellation is in progress');

      const requiresQuote =
        order.status === 'AWAITING_P1' ||
        order.status === 'AWAITING_P2' ||
        order.status === 'READY_FOR_HANDOVER';
      if (requiresQuote && !params.expectedQuoteId) {
        throw new BadRequestException(
          'expectedQuoteId is required for an order payment',
        );
      }
      if (
        params.expectedQuoteId &&
        params.expectedQuoteId.toLowerCase() !== order.current_quote_id
      ) {
        throw new ConflictException(
          'The current quote changed; reload the order',
        );
      }

      const payments = await tx.payment_transactions.findMany({
        where: { order_id: order.id },
        orderBy: { requested_at: 'desc' },
        include: { quotes: { select: { status: true, quote_type: true } } },
      });
      if (
        payments.some(
          (row) =>
            row.provider === 'PAYOS' &&
            row.transaction_type === 'PAYMENT' &&
            row.status === 'PENDING' &&
            row.quotes?.quote_type === 'FINAL' &&
            row.quotes.status === 'SUPERSEDED',
        )
      ) {
        throw new ConflictException(
          'Previous payment link requires reconciliation',
        );
      }
      const now = new Date();
      if (params.redelivery) {
        assertExpectedAmountDue(
          params.expectedAmountDue,
          params.redelivery.amountDue,
        );
        if (
          order.status !== 'READY_FOR_HANDOVER' ||
          order.fulfillment_mode !== 'DELIVERY' ||
          order.quotes_orders_current_quote_idToquotes?.quote_type !==
            'FINAL' ||
          order.quotes_orders_current_quote_idToquotes.status !== 'ACCEPTED' ||
          params.paymentStage !== 'REDELIVERY_FEE' ||
          !Number.isInteger(params.redelivery.amountDue) ||
          params.redelivery.amountDue <= 0
        )
          throw new ConflictException(
            'Order is not eligible to pay for redelivery',
          );
        const priorFees = payments.filter(
          ({ payment_stage, metadata_json }) =>
            payment_stage === 'REDELIVERY_FEE' &&
            metadata_json !== null &&
            typeof metadata_json === 'object' &&
            !Array.isArray(metadata_json) &&
            metadata_json.redeliveryId === params.redelivery?.id,
        );
        if (priorFees.some(({ status }) => status === 'SUCCEEDED'))
          throw new ConflictException('This redelivery fee is already paid');
        const existing = priorFees.find(({ status }) => status === 'PENDING');
        if (existing) {
          if (existing.expires_at && existing.expires_at <= now)
            throw new ConflictException(
              'The previous redelivery fee requires PayOS confirmation',
            );
          return {
            transaction: toPaymentTransactionRecord(existing),
            created: false,
          };
        }
        const created = await tx.payment_transactions.create({
          data: {
            order_id: order.id,
            quote_id: order.current_quote_id,
            payment_stage: 'REDELIVERY_FEE',
            transaction_type: 'PAYMENT',
            payment_method: 'PAYOS',
            provider: 'PAYOS',
            provider_order_code: params.providerOrderCode,
            amount: params.redelivery.amountDue,
            currency: 'VND',
            expires_at: new Date(now.getTime() + 15 * 60 * 1000),
            metadata_json: { redeliveryId: params.redelivery.id },
          },
        });
        return {
          transaction: toPaymentTransactionRecord(created),
          created: true,
        };
      }
      const payment = resolveOrderNextPayment(
        toOrderDetailRecord(order),
        payments.map((row) => toPaymentTransactionRecord(row)),
        now,
      );
      assertExpectedAmountDue(
        params.expectedAmountDue,
        payment?.canPay ? payment.amountDue : 0,
      );
      if (
        !payment?.canPay ||
        (params.paymentStage && payment.stage !== params.paymentStage)
      ) {
        throw new BadRequestException(
          'No payment is due for the requested stage',
        );
      }
      const pending = payments.find(
        ({ id }) => id === payment.pendingAttempt?.transactionId,
      );
      if (pending) {
        return {
          transaction: toPaymentTransactionRecord(pending),
          created: false,
        };
      }

      const staleLinkIsStillOpen = payments.some(
        (row) =>
          row.provider === 'PAYOS' &&
          row.transaction_type === 'PAYMENT' &&
          row.status === 'PENDING' &&
          row.expires_at !== null &&
          row.expires_at > now,
      );
      if (staleLinkIsStillOpen) {
        throw new ConflictException('Hãy chờ link thanh toán trước hết hạn');
      }

      let holdExpiration = Infinity;
      if (payment.stage === 'DEPOSIT_P1') {
        const assignments = await findCertifiedGemstoneAssignments(
          tx,
          order.ring_items.flatMap(({ current_version_id }) =>
            current_version_id ? [current_version_id] : [],
          ),
        );
        // All-NONE stones were reserved when the customer confirmed the Final Quote; FP/SW hold.
        const holds =
          assignments &&
          (await setCertifiedGemstoneAssignments(
            tx,
            assignments,
            toOrderDetailRecord(order).ringItems.every(
              ({ personalizationPackage }) => personalizationPackage === 'NONE',
            )
              ? 'RESERVED'
              : 'HOLD',
          ));
        if (!holds)
          throw new ConflictException(
            'One or more certified gemstones are no longer available',
          );
        holdExpiration = Math.min(
          ...holds.map(({ expires_at }) => expires_at?.getTime() ?? Infinity),
        );
      }

      const created = await tx.payment_transactions.create({
        data: {
          order_id: order.id,
          quote_id: order.current_quote_id,
          payment_stage: payment.stage,
          transaction_type: 'PAYMENT',
          payment_method: 'PAYOS',
          provider: 'PAYOS',
          provider_order_code: params.providerOrderCode,
          amount: new Prisma.Decimal(payment.amountDue),
          currency: payment.currency,
          expires_at: new Date(
            Math.min(
              now.getTime() + 15 * 60 * 1000,
              holdExpiration,
              payment.expiresAt ? Date.parse(payment.expiresAt) : Infinity,
            ),
          ),
          status: 'PENDING',
        },
      });
      return {
        transaction: toPaymentTransactionRecord(created),
        created: true,
      };
    });
  }

  async saveOrderPaymentLink(
    transactionId: string,
    metadata: Record<string, string>,
    claimQuote?: { claimId: string; quoteId: string; decisionEventId: string },
  ): ReturnType<OrderingRepository['saveOrderPaymentLink']> {
    if (!claimQuote)
      return this.persistPaymentLink(this.prisma, transactionId, metadata);
    return this.prisma.$transaction(async (tx) => {
      const quote = await lockCurrentServiceQuote(tx, claimQuote.claimId);
      const source = await tx.payment_transactions.findFirst({
        where: {
          id: transactionId,
          claim_id: claimQuote.claimId,
          quote_id: claimQuote.quoteId,
        },
        select: { id: true },
      });
      if (!source)
        throw new NotFoundException('Claim payment transaction not found');
      const saved = await this.persistPaymentLink(tx, transactionId, metadata);
      return {
        ...saved,
        supersededQuote:
          quote?.id !== claimQuote.quoteId ||
          quote.status !== 'ACCEPTED' ||
          claimQuoteDecisionId(quote) !== claimQuote.decisionEventId,
      };
    });
  }

  private async persistPaymentLink(
    tx: Prisma.TransactionClient,
    transactionId: string,
    metadata: Record<string, string>,
  ) {
    const [updated] = await tx.$queryRaw<
      (Awaited<
        ReturnType<typeof this.prisma.payment_transactions.findUniqueOrThrow>
      > & {
        superseded_quote: boolean;
      })[]
    >`
      UPDATE ordering.payment_transactions
      SET metadata_json = (CASE WHEN jsonb_typeof(metadata_json) = 'object'
        THEN metadata_json ELSE '{}'::jsonb END) || ${JSON.stringify(metadata)}::jsonb
      WHERE id = ${transactionId}::uuid
      RETURNING *, EXISTS (
        SELECT 1 FROM ordering.quotes q
        WHERE q.id = payment_transactions.quote_id
          AND q.quote_type = 'FINAL' AND q.status = 'SUPERSEDED'
      ) AS superseded_quote
    `;
    if (!updated) throw new NotFoundException('Payment transaction not found');
    return {
      transaction: toPaymentTransactionRecord(updated),
      supersededQuote: updated.superseded_quote,
    };
  }

  async findSupersededOrderPaymentAttempts(orderId: string) {
    const rows = await this.prisma.payment_transactions.findMany({
      where: {
        order_id: orderId,
        provider: 'PAYOS',
        transaction_type: 'PAYMENT',
        status: 'PENDING',
        quotes: { quote_type: 'FINAL', status: 'SUPERSEDED' },
      },
      orderBy: { requested_at: 'asc' },
    });
    return rows.map((row) => toPaymentTransactionRecord(row));
  }

  async closeSupersededOrderPaymentAttempt(
    transactionId: string,
  ): Promise<void> {
    await this.prisma.payment_transactions.updateMany({
      where: {
        id: transactionId,
        order_id: { not: null },
        provider: 'PAYOS',
        transaction_type: 'PAYMENT',
        status: 'PENDING',
        quotes: { quote_type: 'FINAL', status: 'SUPERSEDED' },
      },
      data: { status: 'CANCELLED' },
    });
  }

  async closeExpiredRedeliveryFee(transactionId: string) {
    await this.prisma.payment_transactions.updateMany({
      where: {
        id: transactionId,
        provider: 'PAYOS',
        transaction_type: 'PAYMENT',
        payment_stage: 'REDELIVERY_FEE',
        status: 'PENDING',
        expires_at: { lte: new Date() },
      },
      data: { status: 'EXPIRED' },
    });
  }

  beginClaimPaymentAttempt(
    params: Parameters<OrderingRepository['beginClaimPaymentAttempt']>[0],
  ): ReturnType<OrderingRepository['beginClaimPaymentAttempt']> {
    return this.prisma.$transaction(async (tx) => {
      const quote = await lockCurrentServiceQuote(tx, params.claimId);
      if (
        quote?.status !== 'ACCEPTED' ||
        quote.id !== params.expectedQuoteId ||
        claimQuoteDecisionId(quote) !== params.decisionEventId
      ) {
        throw new ConflictException(
          'An accepted current service quote is required',
        );
      }
      const ledger = await readClaimFeeLedger(tx, params.claimId);
      const due = quote.total_amount.minus(ledger.netCredit);
      assertExpectedAmountDue(
        params.expectedAmountDue,
        Math.max(0, due.toNumber()),
      );
      const open = ledger.pending;
      const pending = open[0];
      if (pending) {
        return {
          transaction: toPaymentTransactionRecord(pending),
          created: false,
          superseded: pending.quote_id !== quote.id,
          reusable:
            open.length === 1 &&
            pending.provider === 'PAYOS' &&
            pending.quote_id === quote.id &&
            pending.currency === quote.currency &&
            pending.amount.eq(due) &&
            pending.expires_at !== null &&
            pending.expires_at > new Date(),
          quoteNo: quote.quote_no,
        };
      }

      if (due.lte(0))
        throw new ConflictException('The service quote is already paid');
      if (quote.currency !== 'VND' || !Number.isSafeInteger(due.toNumber())) {
        throw new ConflictException(
          'The remaining service amount cannot be paid by PayOS',
        );
      }

      const row = await tx.payment_transactions.create({
        data: {
          claim_id: params.claimId,
          quote_id: quote.id,
          payment_stage: 'SERVICE_FEE',
          transaction_type: 'PAYMENT',
          payment_method: 'PAYOS',
          provider: 'PAYOS',
          provider_order_code: params.providerOrderCode,
          amount: due,
          currency: quote.currency,
          status: 'PENDING',
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
      return {
        transaction: toPaymentTransactionRecord(row),
        created: true,
        reusable: true,
        quoteNo: quote.quote_no,
      };
    });
  }

  async closeClaimPaymentAttempt(
    transactionId: string,
    status: 'EXPIRED' | 'CANCELLED' | 'FAILED',
    failureReason?: string,
  ): Promise<void> {
    await this.prisma.payment_transactions.updateMany({
      where: {
        id: transactionId,
        status: 'PENDING',
        claim_id: { not: null },
        provider: 'PAYOS',
      },
      data: {
        status,
        ...(status === 'FAILED'
          ? { failed_at: new Date(), failure_reason: failureReason ?? null }
          : {}),
      },
    });
  }

  async findClaimServiceFeePayments(
    claimId: string,
  ): Promise<readonly OrderingPaymentTransactionRecord[]> {
    const rows = await this.prisma.payment_transactions.findMany({
      where: {
        claim_id: claimId,
        payment_stage: 'SERVICE_FEE',
        transaction_type: 'PAYMENT',
        provider: 'PAYOS',
      },
      orderBy: [{ requested_at: 'desc' }, { id: 'asc' }],
    });
    return rows.map((row) => toPaymentTransactionRecord(row));
  }

  async findTransactionByOrderCode(
    orderCode: bigint,
  ): Promise<OrderingPaymentTransactionRecord | undefined> {
    const row = await this.prisma.payment_transactions.findFirst({
      where: { provider: 'PAYOS', provider_order_code: orderCode },
      include: { orders: true, quotes: true },
    });
    return row ? toPaymentTransactionRecord(row) : undefined;
  }

  async markPaymentTransactionSucceeded(
    params: Parameters<
      OrderingRepository['markPaymentTransactionSucceeded']
    >[0],
  ): ReturnType<OrderingRepository['markPaymentTransactionSucceeded']> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.payment_transactions.findUnique({
        where: { id: params.transactionId },
      });
      if (!existing)
        throw new NotFoundException('Payment transaction not found');

      const [order] = existing.order_id
        ? await tx.$queryRaw<
            {
              id: string;
              status: string;
              created_at: Date;
              fulfillment_mode: string | null;
            }[]
          >`
            SELECT id, status, created_at, fulfillment_mode FROM ordering.orders
            WHERE id = ${existing.order_id}::uuid FOR UPDATE
          `
        : [];
      const claimQuote =
        existing.claim_id && existing.payment_stage === 'SERVICE_FEE'
          ? await lockCurrentServiceQuote(tx, existing.claim_id)
          : undefined;
      const isDeposit = order && existing.payment_stage === 'DEPOSIT_P1';
      const lockedPayment = await tx.payment_transactions.findUniqueOrThrow({
        where: { id: params.transactionId },
        include: { quotes: { select: { quote_type: true, status: true } } },
      });
      const previousTiming = readP1PaymentTiming(lockedPayment.metadata_json);
      const canImproveTiming =
        isDeposit &&
        (previousTiming === undefined || previousTiming === 'UNVERIFIED') &&
        (!lockedPayment.provider_transaction_id ||
          lockedPayment.provider_transaction_id ===
            params.providerTransactionId);
      const isDeliveryFinalPayment =
        order?.fulfillment_mode === 'DELIVERY' &&
        ['FINAL_P3', 'FULL_PAYMENT', 'REDELIVERY_FEE'].includes(
          lockedPayment.payment_stage,
        );
      const verifiedPaidAt =
        (isDeposit || isDeliveryFinalPayment) &&
        params.paidAt &&
        params.paidAt >=
          (isDeposit ? order.created_at : lockedPayment.requested_at) &&
        params.paidAt <= params.completedAt
          ? params.paidAt
          : undefined;
      const depositDeadline = isDeposit
        ? resolveP1Deadline(
            toOrderDetailRecord(
              await tx.orders.findUniqueOrThrow({
                where: { id: order.id },
                include: ORDER_WITH_RELATIONS_INCLUDE,
              }),
            ),
          ).getTime()
        : undefined;
      const observedInTime =
        depositDeadline !== undefined &&
        !params.paidAt &&
        params.paymentTimeSource !== undefined &&
        params.completedAt >= lockedPayment.requested_at &&
        params.completedAt.getTime() <= depositDeadline;
      const verifiedTiming =
        verifiedPaidAt && depositDeadline !== undefined
          ? verifiedPaidAt.getTime() <= depositDeadline
            ? 'ON_TIME'
            : 'LATE'
          : observedInTime
            ? 'ON_TIME'
            : undefined;

      const updated = await tx.payment_transactions.updateMany({
        where: {
          id: params.transactionId,
          provider: 'PAYOS',
          transaction_type: 'PAYMENT',
          status:
            (existing.claim_id && existing.payment_stage === 'SERVICE_FEE') ||
            (isDeliveryFinalPayment &&
              order.status === 'READY_FOR_HANDOVER' &&
              lockedPayment.quotes?.quote_type === 'FINAL' &&
              lockedPayment.quotes.status === 'ACCEPTED' &&
              verifiedPaidAt !== undefined) ||
            (order &&
              lockedPayment.quotes?.quote_type === 'FINAL' &&
              lockedPayment.quotes.status === 'SUPERSEDED')
              ? { in: ['PENDING', 'CANCELLED', 'EXPIRED'] }
              : 'PENDING',
        },
        data: {
          status: 'SUCCEEDED',
          completed_at: verifiedPaidAt ?? params.completedAt,
          provider_transaction_id: params.providerTransactionId,
          provider_reference: params.providerReference,
        },
      });
      if (updated.count === 1) {
        const audit = JSON.stringify({
          statusBeforeReconcile: lockedPayment.status,
          statusAfterReconcile: 'SUCCEEDED',
        });
        await tx.$executeRaw`UPDATE ordering.payment_transactions SET metadata_json = COALESCE(metadata_json, '{}'::jsonb) || ${audit}::jsonb WHERE id = ${params.transactionId}::uuid`;
      }
      if (
        isDeliveryFinalPayment &&
        verifiedPaidAt &&
        lockedPayment.status === 'SUCCEEDED' &&
        (!lockedPayment.provider_transaction_id ||
          lockedPayment.provider_transaction_id ===
            params.providerTransactionId)
      ) {
        await tx.payment_transactions.updateMany({
          where: {
            id: lockedPayment.id,
            provider: 'PAYOS',
            transaction_type: 'PAYMENT',
            completed_at: { gt: verifiedPaidAt },
          },
          data: {
            completed_at: verifiedPaidAt,
            provider_transaction_id: params.providerTransactionId,
            provider_reference: params.providerReference,
          },
        });
      }
      if (
        updated.count === 1 &&
        existing.claim_id &&
        claimQuote &&
        ['ACCEPTED', 'CANCELLED', 'DECLINED'].includes(claimQuote.status)
      ) {
        await reserveServiceFeeRefund(
          tx,
          existing.claim_id,
          claimQuote.id,
          claimQuote.status === 'ACCEPTED'
            ? claimQuote.total_amount
            : new Prisma.Decimal(0),
        );
      }
      const timing = verifiedTiming ?? 'UNVERIFIED';
      const timingChanged =
        isDeposit &&
        (updated.count === 1 ||
          (canImproveTiming && verifiedTiming !== undefined));
      if (timingChanged) {
        const evidence = JSON.stringify({
          p1Timing: timing,
          ...(verifiedPaidAt && {
            p1PaidAt: verifiedPaidAt.toISOString(),
            p1TimeSource: params.paymentTimeSource,
          }),
          ...(observedInTime && {
            p1PaidObservedAt: params.completedAt.toISOString(),
            p1TimeSource: params.paymentTimeSource,
          }),
        });
        await tx.$executeRaw`
          UPDATE ordering.payment_transactions
          SET metadata_json = (CASE WHEN jsonb_typeof(metadata_json) = 'object'
            THEN metadata_json ELSE '{}'::jsonb END) || ${evidence}::jsonb,
              completed_at = COALESCE(${verifiedPaidAt ?? null}::timestamptz, completed_at),
              provider_transaction_id = COALESCE(provider_transaction_id, ${params.providerTransactionId ?? null}),
              provider_reference = COALESCE(provider_reference, ${params.providerReference ?? null})
          WHERE id = ${params.transactionId}::uuid AND status = 'SUCCEEDED'
        `;
      }
      const payment = await tx.payment_transactions.findUniqueOrThrow({
        where: { id: params.transactionId },
        include: { orders: true, quotes: true },
      });

      if (order && payment.status === 'SUCCEEDED') {
        if (
          order.status === 'AWAITING_P1' &&
          isDeposit &&
          (timingChanged || params.retryPaymentAction)
        ) {
          await scheduleOrderPaymentAction(
            tx,
            order.id,
            'AWAITING_P1',
            new Date(),
            true,
          );
        } else if (order.status === 'EXPIRED_UNPAID' && timingChanged) {
          await tx.orders.update({
            where: { id: order.id },
            data: {
              payment_attention_reason:
                timing === 'LATE'
                  ? 'P1_PAID_LATE'
                  : 'P1_RECONCILIATION_REQUIRED',
            },
          });
        } else if (
          order.status === 'AWAITING_P2' &&
          (updated.count === 1 || timingChanged || params.retryPaymentAction)
        ) {
          await scheduleOrderPaymentAction(
            tx,
            order.id,
            'AWAITING_P2',
            new Date(),
            true,
          );
        }
      }

      await enqueueSalesPaymentDocuments(tx, payment);
      const transaction = toPaymentTransactionRecord(payment);
      // Single choke point of every PayOS success path (webhook, reconcile, workers): only the
      // first move into SUCCEEDED records the customer notice, in this transaction.
      if (updated.count === 1) {
        await customerNotificationOutbox(tx).notify(
          paymentSucceededNotice(transaction),
        );
      }
      return { transaction, applied: updated.count === 1 };
    });
  }
}
