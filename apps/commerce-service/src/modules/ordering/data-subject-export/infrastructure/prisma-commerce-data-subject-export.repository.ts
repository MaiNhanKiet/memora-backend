import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  DATA_SUBJECT_EXPORT_MAX_ORDERS,
  DATA_SUBJECT_EXPORT_MAX_PAYMENTS,
  type CommerceDataSubjectExportRepository,
  type CommerceDataSubjectRecords,
  type ExportRecord,
} from '../application/data-subject-export.repository';

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function money(value: Prisma.Decimal | null | undefined): string | null {
  return value === null || value === undefined ? null : value.toString();
}

const ORDER_SELECT = {
  id: true,
  order_no: true,
  status: true,
  source_plan_mode: true,
  fulfillment_mode: true,
  guest_email: true,
  guest_phone: true,
  guest_email_verified_at: true,
  recipient_name: true,
  recipient_email: true,
  recipient_phone: true,
  delivery_address_json: true,
  pre_p1_notice_version: true,
  privacy_notice_acknowledged_at: true,
  p1_nonrefund_acknowledged_at: true,
  invoice_no: true,
  invoice_issued_at: true,
  cancelled_at: true,
  cancellation_reason: true,
  created_at: true,
  updated_at: true,
  ring_items: {
    orderBy: { item_no: 'asc' },
    select: {
      id: true,
      item_no: true,
      warranty_started_at: true,
      warranty_expires_at: true,
      warranty_policy_version: true,
      created_at: true,
      ring_item_versions_ring_items_current_version_idToring_item_versions: {
        select: {
          id: true,
          version_no: true,
          status: true,
          target_size: true,
          personalization_package: true,
          memory_enabled: true,
          customer_confirmed_at: true,
          template_variants: {
            select: {
              ring_templates: { select: { code: true, name: true } },
              materials: { select: { code: true, name: true } },
            },
          },
        },
      },
    },
  },
  quotes_quotes_order_idToorders: {
    where: { status: { not: 'DRAFT' } },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      quote_no: true,
      quote_type: true,
      version_no: true,
      status: true,
      subtotal_amount: true,
      delivery_amount: true,
      adjustment_amount: true,
      total_amount: true,
      currency: true,
      valid_until: true,
      issued_at: true,
      accepted_at: true,
      rejected_at: true,
      rejection_reason: true,
      quote_items: {
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        select: {
          ring_item_id: true,
          component_type: true,
          description: true,
          quantity: true,
          unit_amount: true,
          line_amount: true,
        },
      },
    },
  },
  order_cancellation_requests: {
    orderBy: [{ requested_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      status: true,
      reason: true,
      requested_at: true,
      decided_at: true,
      decision_reason: true,
      approved_cost: true,
      payment_credit: true,
      deduction_amount: true,
      refund_amount: true,
    },
  },
} satisfies Prisma.ordersSelect;

type OrderRow = Prisma.ordersGetPayload<{ select: typeof ORDER_SELECT }>;

const PAYMENT_SELECT = {
  id: true,
  order_id: true,
  quote_id: true,
  payment_stage: true,
  transaction_type: true,
  provider: true,
  payment_method: true,
  related_transaction_id: true,
  amount: true,
  currency: true,
  status: true,
  requested_at: true,
  expires_at: true,
  completed_at: true,
  failed_at: true,
  failure_reason: true,
  receipt_no: true,
  receipt_issued_at: true,
  refund_payouts: {
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      amount: true,
      currency: true,
      account_last4: true,
      recipient_name: true,
      status: true,
      submitted_at: true,
      completed_at: true,
      created_at: true,
    },
  },
} satisfies Prisma.payment_transactionsSelect;

type PaymentRow = Prisma.payment_transactionsGetPayload<{
  select: typeof PAYMENT_SELECT;
}>;

/**
 * Exported: what the customer gave or was shown (orders, recipient and address, ring items with
 * warranty, issued quotes, cancellations, payments, refunds and payouts). Not exported: provider
 * order codes, transaction ids and references, payment metadata (webhook bodies, checkout links),
 * payout ids, reference ids, idempotency keys and fingerprints, staff ids, cost evidence, internal
 * payment-action scheduling fields and storage keys of invoices and receipts.
 */
export function toOrderRecord(order: OrderRow): ExportRecord {
  return {
    id: order.id,
    orderNo: order.order_no,
    status: order.status,
    sourcePlanMode: order.source_plan_mode,
    fulfillmentMode: order.fulfillment_mode,
    guestEmail: order.guest_email,
    guestPhone: order.guest_phone,
    guestEmailVerifiedAt: iso(order.guest_email_verified_at),
    recipient: {
      name: order.recipient_name,
      email: order.recipient_email,
      phone: order.recipient_phone,
      deliveryAddress: order.delivery_address_json ?? null,
    },
    preP1NoticeVersion: order.pre_p1_notice_version,
    privacyNoticeAcknowledgedAt: iso(order.privacy_notice_acknowledged_at),
    p1NonrefundAcknowledgedAt: iso(order.p1_nonrefund_acknowledged_at),
    invoiceNo: order.invoice_no,
    invoiceIssuedAt: iso(order.invoice_issued_at),
    cancelledAt: iso(order.cancelled_at),
    cancellationReason: order.cancellation_reason,
    createdAt: iso(order.created_at),
    updatedAt: iso(order.updated_at),
    ringItems: order.ring_items.map((item) => {
      const version =
        item.ring_item_versions_ring_items_current_version_idToring_item_versions;
      return {
        id: item.id,
        itemNo: item.item_no,
        warrantyStartedAt: iso(item.warranty_started_at),
        warrantyExpiresAt: iso(item.warranty_expires_at),
        warrantyPolicyVersion: item.warranty_policy_version,
        createdAt: iso(item.created_at),
        currentVersion: version
          ? {
              id: version.id,
              versionNo: version.version_no,
              status: version.status,
              templateCode: version.template_variants.ring_templates.code,
              templateName: version.template_variants.ring_templates.name,
              materialCode: version.template_variants.materials.code,
              materialName: version.template_variants.materials.name,
              targetSize: money(version.target_size),
              personalizationPackage: version.personalization_package,
              memoryEnabled: version.memory_enabled,
              customerConfirmedAt: iso(version.customer_confirmed_at),
            }
          : null,
      };
    }),
    quotes: order.quotes_quotes_order_idToorders.map((quote) => ({
      id: quote.id,
      quoteNo: quote.quote_no,
      quoteType: quote.quote_type,
      versionNo: quote.version_no,
      status: quote.status,
      subtotalAmount: money(quote.subtotal_amount),
      deliveryAmount: money(quote.delivery_amount),
      adjustmentAmount: money(quote.adjustment_amount),
      totalAmount: money(quote.total_amount),
      currency: quote.currency,
      validUntil: iso(quote.valid_until),
      issuedAt: iso(quote.issued_at),
      acceptedAt: iso(quote.accepted_at),
      rejectedAt: iso(quote.rejected_at),
      rejectionReason: quote.rejection_reason,
      items: quote.quote_items.map((line) => ({
        ringItemId: line.ring_item_id,
        componentType: line.component_type,
        description: line.description,
        quantity: money(line.quantity),
        unitAmount: money(line.unit_amount),
        lineAmount: money(line.line_amount),
      })),
    })),
    cancellations: order.order_cancellation_requests.map((request) => ({
      id: request.id,
      status: request.status,
      reason: request.reason,
      requestedAt: iso(request.requested_at),
      decidedAt: iso(request.decided_at),
      decisionReason: request.decision_reason,
      approvedCost: money(request.approved_cost),
      paymentCredit: money(request.payment_credit),
      deductionAmount: money(request.deduction_amount),
      refundAmount: money(request.refund_amount),
    })),
  };
}

export function toPaymentRecord(payment: PaymentRow): ExportRecord {
  return {
    id: payment.id,
    orderId: payment.order_id,
    quoteId: payment.quote_id,
    paymentStage: payment.payment_stage,
    transactionType: payment.transaction_type,
    provider: payment.provider,
    paymentMethod: payment.payment_method,
    relatedTransactionId: payment.related_transaction_id,
    amount: money(payment.amount),
    currency: payment.currency,
    status: payment.status,
    requestedAt: iso(payment.requested_at),
    expiresAt: iso(payment.expires_at),
    completedAt: iso(payment.completed_at),
    failedAt: iso(payment.failed_at),
    failureReason: payment.failure_reason,
    receiptNo: payment.receipt_no,
    receiptIssuedAt: iso(payment.receipt_issued_at),
    refundPayouts: payment.refund_payouts.map((payout) => ({
      id: payout.id,
      amount: money(payout.amount),
      currency: payout.currency,
      accountLast4: payout.account_last4,
      recipientName: payout.recipient_name,
      status: payout.status,
      submittedAt: iso(payout.submitted_at),
      completedAt: iso(payout.completed_at),
      createdAt: iso(payout.created_at),
    })),
  };
}

@Injectable()
export class PrismaCommerceDataSubjectExportRepository implements CommerceDataSubjectExportRepository {
  constructor(private readonly prisma: PrismaService) {}

  readCustomerRecords(
    customerIdentityId: string,
  ): Promise<CommerceDataSubjectRecords> {
    return this.prisma.$transaction(
      async (tx) => {
        const orders = await tx.orders.findMany({
          where: { owner_customer_identity_id: customerIdentityId },
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
          take: DATA_SUBJECT_EXPORT_MAX_ORDERS + 1,
          select: ORDER_SELECT,
        });
        const ordersTruncated = orders.length > DATA_SUBJECT_EXPORT_MAX_ORDERS;
        const exported = orders.slice(0, DATA_SUBJECT_EXPORT_MAX_ORDERS);
        const payments =
          exported.length === 0
            ? []
            : await tx.payment_transactions.findMany({
                where: { order_id: { in: exported.map((order) => order.id) } },
                orderBy: [{ requested_at: 'asc' }, { id: 'asc' }],
                take: DATA_SUBJECT_EXPORT_MAX_PAYMENTS + 1,
                select: PAYMENT_SELECT,
              });
        return {
          orders: exported.map(toOrderRecord),
          payments: payments
            .slice(0, DATA_SUBJECT_EXPORT_MAX_PAYMENTS)
            .map(toPaymentRecord),
          ordersTruncated,
          paymentsTruncated: payments.length > DATA_SUBJECT_EXPORT_MAX_PAYMENTS,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
