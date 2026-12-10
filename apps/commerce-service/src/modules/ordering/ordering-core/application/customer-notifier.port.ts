import type { NotificationType } from '@app/contracts';

/**
 * Customer inbox notifications emitted by Commerce for an existing state transition (plan
 * notification-realtime-push, phase 5, decision N4). Inbox-only types: no email.
 */
export type CustomerNotificationType = Extract<
  NotificationType,
  | 'PAYMENT_SUCCEEDED'
  | 'ORDER_PAYMENT_EXPIRED'
  | 'ORDER_CANCELLED'
  | 'ORDER_CANCELLATION_APPROVED'
  | 'ORDER_CANCELLATION_REJECTED'
  | 'REFUND_PAID'
  | 'DESIGN_APPROVED'
  | 'DESIGN_CHANGES_REQUESTED'
  | 'FINAL_QUOTE_READY'
>;

/** What the event is about; the relay resolves the customer and order code from it when sending. */
export type CustomerNotificationSubject =
  | { readonly kind: 'ORDER'; readonly orderId: string }
  /** A payment or refund row: its order, or its after-sales claim (service fee, claim refund). */
  | { readonly kind: 'PAYMENT_TRANSACTION'; readonly transactionId: string };

export interface CustomerNotice {
  readonly type: CustomerNotificationType;
  /**
   * Stable event id, `<TYPE>:<entityId>[:<version>]`: a retry or replay of the same transition
   * sends the same id, so Experience never stores it twice.
   */
  readonly eventId: string;
  readonly subject: CustomerNotificationSubject;
  /** Extra template variables (orderCode and actionPath are filled when the relay sends). */
  readonly variables?: Readonly<Record<string, string>>;
}

/**
 * Customer notices are recorded in the Commerce notification outbox (`ordering.notification_outbox`)
 * inside the transaction of the state transition that caused them (plan commerce-notification-outbox,
 * C-2/C-4): the repository that performs the transition writes them, so a rolled-back transition
 * leaves no notice and a committed one is never lost. A relay forwards each row to Experience
 * EnqueueNotification after commit, with retry. A duplicate `eventId` is ignored, so a replay of
 * the same transition never stores a second row. The builders below decide which notice a
 * transition produces; `undefined` means none.
 */
export interface CustomerNotifier {
  /**
   * Records the notices in the outbox, in the database transaction this notifier is bound to
   * (infrastructure binds one per transaction). `undefined` entries are skipped; a notice whose
   * `eventId` is already recorded is ignored. A failure throws and rolls the transition back.
   */
  notify(...notices: readonly (CustomerNotice | undefined)[]): Promise<void>;
}

/** PAYMENT_SUCCEEDED after the first committed move of a PayOS payment into SUCCEEDED. */
export function paymentSucceededNotice(payment: {
  readonly id: string;
  readonly paymentStage: string;
}): CustomerNotice {
  return {
    type: 'PAYMENT_SUCCEEDED',
    eventId: `PAYMENT_SUCCEEDED:${payment.id}`,
    subject: { kind: 'PAYMENT_TRANSACTION', transactionId: payment.id },
    variables: { paymentLabel: paymentStageLabel(payment.paymentStage) },
  };
}

/** ORDER_PAYMENT_EXPIRED after the AWAITING_P1 -> EXPIRED_UNPAID move (terminal, once per order). */
export function orderPaymentExpiredNotice(orderId: string): CustomerNotice {
  return {
    type: 'ORDER_PAYMENT_EXPIRED',
    eventId: `ORDER_PAYMENT_EXPIRED:${orderId}`,
    subject: { kind: 'ORDER', orderId },
  };
}

/** ORDER_CANCELLED when the order is CANCELLED (terminal, so one event per order). */
export function orderCancelledNotice(order: {
  readonly id: string;
  readonly status: string;
}): CustomerNotice | undefined {
  return order.status === 'CANCELLED'
    ? {
        type: 'ORDER_CANCELLED',
        eventId: `ORDER_CANCELLED:${order.id}`,
        subject: { kind: 'ORDER', orderId: order.id },
      }
    : undefined;
}

/**
 * Cancellation request decided: REJECTED, or approved (CANCELLED / REFUND_PENDING). A replay of
 * the decided request produces the same event id. PROCESSING (not final yet) produces nothing.
 */
export function cancellationDecisionNotice(
  orderId: string,
  summary: { readonly requestId: string; readonly status: string },
): CustomerNotice | undefined {
  const type =
    summary.status === 'REJECTED'
      ? 'ORDER_CANCELLATION_REJECTED'
      : summary.status === 'CANCELLED' || summary.status === 'REFUND_PENDING'
        ? 'ORDER_CANCELLATION_APPROVED'
        : undefined;
  return type === undefined
    ? undefined
    : {
        type,
        eventId: `${type}:${summary.requestId}`,
        subject: { kind: 'ORDER', orderId },
      };
}

/**
 * Manager design decision (Operations design review): approved or changes requested. Event id
 * per version and submission, so a re-submitted version is a new event. Other review statuses
 * produce nothing.
 */
export function designDecisionNotice(
  orderId: string,
  result: {
    readonly ringItemVersionId: string;
    readonly status: string;
    readonly submittedAt?: Date;
  },
): CustomerNotice | undefined {
  const type =
    result.status === 'MANAGER_APPROVED'
      ? 'DESIGN_APPROVED'
      : result.status === 'CHANGES_REQUESTED'
        ? 'DESIGN_CHANGES_REQUESTED'
        : undefined;
  if (type === undefined) return undefined;
  const round = result.submittedAt?.getTime() ?? 0;
  return {
    type,
    eventId: `${type}:${result.ringItemVersionId}:${round}`,
    subject: { kind: 'ORDER', orderId },
  };
}

/**
 * FINAL_QUOTE_READY after the Manager publishes a final quote (DRAFT -> ISSUED, order
 * AWAITING_FINAL_CONFIRMATION). Only this Manager path; the All-NONE create-order flow issues and
 * confirms in one step (nothing to confirm).
 */
export function finalQuoteReadyNotice(
  orderId: string,
  quoteId: string,
): CustomerNotice {
  return {
    type: 'FINAL_QUOTE_READY',
    eventId: `FINAL_QUOTE_READY:${quoteId}`,
    subject: { kind: 'ORDER', orderId },
  };
}

/** Customer-facing label of a payment stage (PAYMENT_SUCCEEDED `paymentLabel`). */
export function paymentStageLabel(stage: string): string {
  switch (stage) {
    case 'DEPOSIT_P1':
      return 'đặt cọc';
    case 'MILESTONE_P2':
      return 'đợt 2';
    case 'FINAL_P3':
      return 'phần còn lại';
    case 'FULL_PAYMENT':
      return 'toàn bộ';
    case 'REDELIVERY_FEE':
      return 'phí giao lại';
    case 'SERVICE_FEE':
      return 'phí dịch vụ hậu mãi';
    default:
      return 'đơn hàng';
  }
}

/**
 * REFUND_PAID when the refund row is SUCCEEDED after a manual settlement confirmation or a PayOS
 * payout (settled by this call or an earlier one). One event per refund row.
 */
export function refundPaidNotice(refund: {
  readonly refundTransactionId: string;
  readonly refundStatus: string;
}): CustomerNotice | undefined {
  return refund.refundStatus === 'SUCCEEDED'
    ? {
        type: 'REFUND_PAID',
        eventId: `REFUND_PAID:${refund.refundTransactionId}`,
        subject: {
          kind: 'PAYMENT_TRANSACTION',
          transactionId: refund.refundTransactionId,
        },
      }
    : undefined;
}
