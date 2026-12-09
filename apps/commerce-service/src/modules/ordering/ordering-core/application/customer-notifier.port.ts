import type { NotificationType } from '@app/contracts';

/**
 * Customer inbox notifications emitted by Commerce after an existing state transition has committed
 * (plan notification-realtime-push, phase 5, decision N4). Inbox-only types: no email.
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

/** What the event is about; the notifier resolves the customer and order code from it. */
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
  /** Extra template variables (orderCode and actionPath are filled by the notifier). */
  readonly variables?: Readonly<Record<string, string>>;
}

export const CUSTOMER_NOTIFIER = Symbol('CUSTOMER_NOTIFIER');

export interface CustomerNotifier {
  /**
   * Best effort, after commit: never throws and never undoes the transition. A failure is logged
   * and the event is not retried (Commerce has no outbox); a replay of the same transition resends
   * the same event id.
   */
  notify(notice: CustomerNotice): Promise<void>;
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
 * REFUND_PAID after the committed PENDING -> SUCCEEDED of a refund row (PayOS payout or manual
 * confirmation). One event per refund row.
 */
export function notifyRefundPaid(
  notifier: CustomerNotifier,
  refundTransactionId: string,
): void {
  void notifier.notify({
    type: 'REFUND_PAID',
    eventId: `REFUND_PAID:${refundTransactionId}`,
    subject: {
      kind: 'PAYMENT_TRANSACTION',
      transactionId: refundTransactionId,
    },
  });
}
