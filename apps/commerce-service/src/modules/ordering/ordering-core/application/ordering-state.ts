import { p1DeadlineFrom, readP1PaymentTiming } from '../domain/p1-payment-time';
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { OrderNextPayment, StageGateItem } from '@app/contracts';
import type {
  OrderingDetailRecord,
  OrderingQuoteSummaryRecord,
  OrderingPaymentTransactionRecord,
} from './ordering.repository';

export const ORDER_STATUS_TRANSITIONS: Record<string, readonly string[]> = {
  AWAITING_P1: ['CANCELLED'],
  DESIGN_IN_PROGRESS: ['CANCELLED'],
  PENDING_FINAL_QUOTE: ['CANCELLED'],
  AWAITING_FINAL_CONFIRMATION: ['CANCELLED'],
  AWAITING_P2: ['CANCELLED'],
  MANUFACTURING: ['COMPLETED_MANUFACTURING', 'READY_FOR_DELIVERY', 'CANCELLED'],
  COMPLETED_MANUFACTURING: ['READY_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

export const CANCELLABLE_ORDER_STATUSES: readonly string[] = [
  'AWAITING_P1',
  'PENDING_FINAL_QUOTE',
  'AWAITING_FINAL_CONFIRMATION',
];

export function assertValidOrderStatusTransition(
  previousStatus: string,
  targetStatus: string,
): void {
  const allowed = ORDER_STATUS_TRANSITIONS[previousStatus] ?? [];
  if (!allowed.includes(targetStatus)) {
    throw new BadRequestException(
      `Cannot transition order status from '${previousStatus}' to '${targetStatus}'. Allowed: [${allowed.join(', ')}]`,
    );
  }
}

export interface FinalQuoteRingItem {
  readonly id: string;
  readonly version: {
    readonly id: string;
    readonly ringItemId: string;
    readonly status: string;
    readonly personalizationPackage: string;
    readonly customerConfirmedAt?: Date | null;
  } | null;
}

/**
 * Stable reasons a ring item does not satisfy the Final Quote gate. Staff reads show them per
 * ring item; creating a Final Quote rejects the order with the same rule.
 */
export type FinalQuoteRingItemBlocker =
  | 'NO_CURRENT_VERSION'
  | 'UNSUPPORTED_PERSONALIZATION_PACKAGE'
  | 'VERSION_STATUS_NOT_READY'
  | 'DESIGN_NOT_MANAGER_APPROVED'
  | 'AWAITING_CUSTOMER_CONFIRMATION';

/**
 * The single Final Quote gate for one ring item: NONE needs REVIEW_NOT_REQUIRED, FINGERPRINT and
 * SOUNDWAVE need MANAGER_APPROVED plus the customer's confirmation of that same current version.
 * Returns undefined when the ring item is ready.
 */
export function resolveFinalQuoteRingItemBlocker(
  item: FinalQuoteRingItem,
): FinalQuoteRingItemBlocker | undefined {
  const { version } = item;
  if (!version || version.ringItemId !== item.id) return 'NO_CURRENT_VERSION';
  if (
    !['NONE', 'FINGERPRINT', 'SOUNDWAVE'].includes(
      version.personalizationPackage,
    )
  )
    return 'UNSUPPORTED_PERSONALIZATION_PACKAGE';
  if (version.personalizationPackage === 'NONE')
    return version.status === 'REVIEW_NOT_REQUIRED'
      ? undefined
      : 'VERSION_STATUS_NOT_READY';
  // final-quote-two-step (Kiệt, 2026-12-11): the Manager's approval is enough. The customer
  // already approved this exact placement before submitting it; paying P2 records the design
  // confirmation (customer_confirmed_at) together with the Final Confirmation.
  return version.status === 'MANAGER_APPROVED'
    ? undefined
    : 'DESIGN_NOT_MANAGER_APPROVED';
}

export function resolveFinalQuotePreparationStatus(
  items: readonly FinalQuoteRingItem[],
) {
  return items.some(
    ({ version }) =>
      version?.personalizationPackage === 'FINGERPRINT' ||
      version?.personalizationPackage === 'SOUNDWAVE',
  )
    ? 'DESIGN_IN_PROGRESS'
    : 'PENDING_FINAL_QUOTE';
}

export function resolveFinalQuoteVersions(
  orderStatus: string,
  action: 'prepare' | 'confirm',
  items: readonly FinalQuoteRingItem[],
): Record<string, string> {
  const expectedStatus =
    action === 'confirm'
      ? 'AWAITING_FINAL_CONFIRMATION'
      : resolveFinalQuotePreparationStatus(items);
  if (orderStatus !== expectedStatus || items.length === 0) {
    throw new ConflictException(
      `The order must contain ring items and be in ${expectedStatus} for this final quote action`,
    );
  }

  return Object.fromEntries(
    items.map((item) => {
      if (resolveFinalQuoteRingItemBlocker(item) || !item.version) {
        throw new ConflictException(
          `Ring item ${item.id} does not have a current version ready for the final quote`,
        );
      }
      return [item.id, item.version.id];
    }),
  );
}

export function assertOrderCancellable(status: string): void {
  if (!CANCELLABLE_ORDER_STATUSES.includes(status)) {
    throw new BadRequestException(
      `Order in status '${status}' cannot be cancelled. Only pre-production orders can be cancelled.`,
    );
  }
}

export function resolveOrderStageGates(
  orderStatus: string,
  createdAtIso: string,
  hasPersonalization: boolean,
): StageGateItem[] {
  const isAllNone = !hasPersonalization;

  return [
    {
      stageCode: 'CREATION',
      stageName: 'Khởi tạo đơn hàng',
      status: 'COMPLETED',
      isCurrent: false,
      completedAt: createdAtIso,
      source: 'RECORDED',
    },
    {
      stageCode: 'DEPOSIT_P1',
      stageName: 'Đặt cọc P1 (30%)',
      status:
        orderStatus === 'AWAITING_P1'
          ? 'ACTIVE'
          : isAllNone &&
              ['PENDING_FINAL_QUOTE', 'AWAITING_FINAL_CONFIRMATION'].includes(
                orderStatus,
              )
            ? 'PENDING'
            : 'COMPLETED',
      isCurrent: orderStatus === 'AWAITING_P1',
      source: 'DERIVED',
    },
    {
      stageCode: 'PERSONALIZATION_SOURCE',
      stageName: 'Thu thập dữ liệu cá nhân hóa',
      status: isAllNone
        ? 'SKIPPED'
        : orderStatus === 'DESIGN_IN_PROGRESS'
          ? 'ACTIVE'
          : 'PENDING',
      isCurrent: orderStatus === 'DESIGN_IN_PROGRESS',
      source: 'DERIVED',
    },
    {
      stageCode: 'FINAL_QUOTE_APPROVAL',
      stageName: 'Thẩm định báo giá & Chốt thiết kế',
      status:
        orderStatus === 'PENDING_FINAL_QUOTE' ||
        orderStatus === 'AWAITING_FINAL_CONFIRMATION'
          ? 'ACTIVE'
          : [
                ...(isAllNone ? ['AWAITING_P1'] : []),
                'AWAITING_P2',
                'PRODUCTION_AUTHORIZED',
                'IN_PRODUCTION',
                'READY_FOR_HANDOVER',
                'COMPLETED',
              ].includes(orderStatus)
            ? 'COMPLETED'
            : 'PENDING',
      isCurrent:
        orderStatus === 'PENDING_FINAL_QUOTE' ||
        orderStatus === 'AWAITING_FINAL_CONFIRMATION',
      source: 'DERIVED',
    },
    {
      stageCode: 'PRODUCTION',
      stageName: 'Chế tác & Kiểm định chất lượng',
      status: orderStatus === 'IN_PRODUCTION' ? 'ACTIVE' : 'PENDING',
      isCurrent: orderStatus === 'IN_PRODUCTION',
      source: 'DERIVED',
    },
    {
      stageCode: 'FULFILLMENT',
      stageName: 'Bàn giao / Giao hàng',
      status: orderStatus === 'COMPLETED' ? 'COMPLETED' : 'PENDING',
      isCurrent: orderStatus === 'READY_FOR_HANDOVER',
      source: 'DERIVED',
    },
  ];
}

export function resolvePaymentCredit(
  payments: readonly OrderingPaymentTransactionRecord[],
  quote: Pick<OrderingQuoteSummaryRecord, 'id' | 'currency'>,
  creditedStages: ReadonlySet<string>,
  restrictToQuote: boolean,
): number {
  const succeeded = payments.filter(
    (item) => item.status === 'SUCCEEDED' && item.currency === quote.currency,
  );
  const eligiblePayments = succeeded.filter(
    (item) =>
      item.transactionType === 'PAYMENT' &&
      creditedStages.has(item.paymentStage) &&
      (item.paymentStage !== 'DEPOSIT_P1' ||
        !['LATE', 'UNVERIFIED'].includes(
          readP1PaymentTiming(item.metadataJson) ?? '',
        )) &&
      (!restrictToQuote || item.quoteId === quote.id),
  );
  const paymentIds = new Set(eligiblePayments.map(({ id }) => id));
  const refundedAmount = succeeded
    .filter(
      (item) =>
        item.transactionType === 'REFUND' &&
        item.relatedTransactionId &&
        paymentIds.has(item.relatedTransactionId),
    )
    .reduce((total, item) => total + item.amount, 0);
  return Math.max(
    0,
    eligiblePayments.reduce((total, item) => total + item.amount, 0) -
      refundedAmount,
  );
}

export const FINAL_PAYMENT_CREDIT_STAGES: ReadonlySet<string> = new Set([
  'DEPOSIT_P1',
  'MILESTONE_P2',
  'FINAL_P3',
  'FULL_PAYMENT',
]);

export function finalPaymentTransactions(
  order: OrderingDetailRecord,
  payments: readonly OrderingPaymentTransactionRecord[],
): readonly OrderingPaymentTransactionRecord[] {
  if (
    order.fulfillmentMode !== 'DELIVERY' ||
    order.ringItems.length === 0 ||
    order.ringItems.some(
      ({ personalizationPackage }) => personalizationPackage !== 'NONE',
    )
  ) {
    return payments;
  }

  return payments.filter(
    (item) =>
      item.transactionType !== 'PAYMENT' ||
      (item.provider === 'PAYOS' && item.paymentMethod === 'PAYOS'),
  );
}

export function isFinalPaymentSatisfied(
  order: OrderingDetailRecord,
  payments: readonly OrderingPaymentTransactionRecord[],
): boolean {
  const quote = order.currentQuote;
  if (
    quote?.quoteType !== 'FINAL' ||
    quote.status !== 'ACCEPTED' ||
    quote.currency !== 'VND' ||
    quote.totalAmount < 0
  ) {
    return false;
  }
  return (
    resolvePaymentCredit(
      finalPaymentTransactions(order, payments),
      quote,
      FINAL_PAYMENT_CREDIT_STAGES,
      false,
    ) >= Math.round(quote.totalAmount)
  );
}

/**
 * P1 deadline. FP/SW: 24h from order creation. All-NONE: 24h from the moment the customer
 * confirmed the Final Quote (the accepted quote time), so the wait for a Manager-issued Final
 * Quote is not counted.
 */
export function resolveP1Deadline(
  order: Pick<OrderingDetailRecord, 'createdAt' | 'ringItems' | 'currentQuote'>,
): Date {
  const allNone =
    order.ringItems.length > 0 &&
    order.ringItems.every(
      ({ personalizationPackage }) => personalizationPackage === 'NONE',
    );
  const start =
    allNone && order.currentQuote?.acceptedAt
      ? order.currentQuote.acceptedAt
      : order.createdAt;
  return p1DeadlineFrom(start);
}

export function resolveOrderNextPayment(
  order: OrderingDetailRecord,
  payments: readonly OrderingPaymentTransactionRecord[],
  now = new Date(),
): OrderNextPayment | undefined {
  const quote = order.currentQuote;
  if (!quote || quote.totalAmount <= 0 || quote.currency !== 'VND') {
    return undefined;
  }

  const hasPersonalization = order.ringItems.some(
    ({ personalizationPackage }) =>
      personalizationPackage === 'FINGERPRINT' ||
      personalizationPackage === 'SOUNDWAVE',
  );
  let stage: string;
  let target: number;
  // Pricing rules (Q3, 2026-12-11): the delivery fee is not part of P1; it is collected with
  // the last payment before handover (P2 for FP/SW, P3 for All-NONE).
  const ringsTotal = quote.totalAmount - quote.deliveryAmount;
  if (
    order.status === 'AWAITING_P1' &&
    ((hasPersonalization &&
      quote.quoteType === 'PROVISIONAL' &&
      quote.status === 'ISSUED') ||
      // All-NONE: P1 is 30% of the Final Quote the customer already confirmed.
      (!hasPersonalization &&
        order.ringItems.length > 0 &&
        quote.quoteType === 'FINAL' &&
        quote.status === 'ACCEPTED'))
  ) {
    stage = 'DEPOSIT_P1';
    target = Math.round(ringsTotal * 0.3);
  } else if (
    quote.quoteType === 'FINAL' &&
    (quote.status === 'ACCEPTED' ||
      // final-quote-pay-to-confirm: an FP/SW Final Quote is payable once ISSUED; paying P2
      // records the customer's confirmation.
      (quote.status === 'ISSUED' &&
        order.status === 'AWAITING_P2' &&
        hasPersonalization))
  ) {
    if (order.status === 'AWAITING_P2' && hasPersonalization) {
      stage = 'MILESTONE_P2';
      target = Math.ceil(ringsTotal * 0.7) + quote.deliveryAmount;
    } else if (order.status === 'READY_FOR_HANDOVER') {
      // All-NONE pays the remainder (total minus P1) as P3, PayOS only.
      stage = 'FINAL_P3';
      target = Math.round(quote.totalAmount);
    } else {
      return undefined;
    }
  } else {
    return undefined;
  }

  const creditedStages =
    stage === 'DEPOSIT_P1'
      ? new Set(['DEPOSIT_P1'])
      : FINAL_PAYMENT_CREDIT_STAGES;
  const paidAmount = resolvePaymentCredit(
    stage === 'FINAL_P3' && !hasPersonalization
      ? finalPaymentTransactions(order, payments)
      : payments,
    quote,
    creditedStages,
    stage === 'DEPOSIT_P1',
  );
  const amountDue = Math.max(0, target - paidAmount);
  const expiresAt =
    stage === 'DEPOSIT_P1' ? resolveP1Deadline(order) : undefined;
  const depositNeedsReconciliation =
    stage === 'DEPOSIT_P1' &&
    payments.some(
      (payment) =>
        payment.status === 'SUCCEEDED' &&
        payment.transactionType === 'PAYMENT' &&
        payment.paymentStage === stage &&
        payment.quoteId === quote.id &&
        readP1PaymentTiming(payment.metadataJson) === 'UNVERIFIED',
    );
  const canPay =
    amountDue > 0 &&
    !depositNeedsReconciliation &&
    (!expiresAt || expiresAt > now);
  const pending = payments.find(
    (item) =>
      canPay &&
      item.transactionType === 'PAYMENT' &&
      item.provider === 'PAYOS' &&
      item.status === 'PENDING' &&
      item.paymentStage === stage &&
      item.quoteId === quote.id &&
      item.currency === quote.currency &&
      item.amount === amountDue &&
      item.expiresAt &&
      item.expiresAt > now,
  );

  return {
    stage,
    amountDue,
    paidAmount,
    orderTotal: quote.totalAmount,
    currency: quote.currency,
    canPay,
    expiresAt: expiresAt?.toISOString(),
    pendingAttempt: pending
      ? {
          transactionId: pending.id,
          expiresAt: pending.expiresAt?.toISOString(),
        }
      : undefined,
  };
}

/**
 * The payment that triggers the Production Lock is fully credited and the lock is not created yet
 * (the lock moves the order out of AWAITING_P1 / AWAITING_P2): All-NONE P1 or FP/SW P2. An order
 * whose cancellation is being processed is not waiting for production.
 */
export function isPaidForProductionLock(
  order: Pick<
    OrderingDetailRecord,
    'status' | 'ringItems' | 'cancellationRequest'
  >,
  nextPayment: OrderNextPayment | undefined,
): boolean {
  if (
    order.cancellationRequest &&
    ['PROCESSING', 'REFUND_PENDING'].includes(order.cancellationRequest.status)
  )
    return false;
  if (!nextPayment || nextPayment.amountDue > 0 || nextPayment.paidAmount <= 0)
    return false;
  const hasPersonalization = order.ringItems.some(
    ({ personalizationPackage }) => personalizationPackage !== 'NONE',
  );
  return (
    (order.status === 'AWAITING_P1' &&
      !hasPersonalization &&
      nextPayment.stage === 'DEPOSIT_P1') ||
    (order.status === 'AWAITING_P2' &&
      hasPersonalization &&
      nextPayment.stage === 'MILESTONE_P2')
  );
}
