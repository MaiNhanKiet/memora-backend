import type { AdminOrderDeadline } from '@app/contracts';
import { p1DeadlineFrom } from '../domain/p1-payment-time';

/** order-list-actions (Kiệt, 2026-12-11): attention reasons of the RESOLVE_PRODUCTION queue. */
export const PRODUCTION_ATTENTION_REASONS: readonly string[] = [
  'STOCK_UNAVAILABLE',
  'PRODUCTION_LOCK_RETRY_EXHAUSTED',
  'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED',
];

/** Attention reasons of the RECONCILE_PAYMENT queue. */
export const PAYMENT_ATTENTION_REASONS: readonly string[] = [
  'P1_PAID_LATE',
  'P1_RECONCILIATION_REQUIRED',
];

/** Cancellation request statuses that still need a Manager (decide, or resume when stuck). */
export const OPEN_CANCELLATION_STATUSES: readonly string[] = [
  'REQUESTED',
  'PROCESSING',
];

const WAITING_CUSTOMER: readonly string[] = [
  'AWAITING_P1',
  'DESIGN_IN_PROGRESS',
  'AWAITING_FINAL_CONFIRMATION',
  'AWAITING_P2',
];
const IN_PRODUCTION: readonly string[] = [
  'PRODUCTION_AUTHORIZED',
  'IN_PRODUCTION',
];

export interface AdminOrderWorkInput {
  readonly status: string;
  readonly attentionReason?: string;
  readonly cancellationOpen: boolean;
  /**
   * confirm-refund-queue: the cancellation is REFUND_PENDING and its order refund has bank
   * evidence the Manager has not confirmed yet.
   */
  readonly refundAwaitingConfirmation?: boolean;
  readonly createdAt: Date;
  readonly paidAmount: number;
  readonly currentQuote?: {
    readonly totalAmount: number;
    readonly acceptedAt?: Date;
    readonly validUntil?: Date;
  };
}

/**
 * The Manager's next action on one order, in queue priority (the same order sort=urgency uses),
 * the nearest deadline Commerce knows, and what is still due. CALL_DELIVERY_DATE comes from
 * Operations and is set by the Gateway.
 */
export function adminOrderWork(order: AdminOrderWorkInput): {
  nextAction: string;
  nextDeadline?: AdminOrderDeadline;
  dueAmount: number;
} {
  const reason = order.attentionReason;
  const nextAction = order.cancellationOpen
    ? 'DECIDE_CANCELLATION'
    : order.refundAwaitingConfirmation
      ? 'CONFIRM_REFUND'
      : reason && PRODUCTION_ATTENTION_REASONS.includes(reason)
        ? 'RESOLVE_PRODUCTION'
        : reason && PAYMENT_ATTENTION_REASONS.includes(reason)
          ? 'RECONCILE_PAYMENT'
          : order.status === 'PENDING_FINAL_QUOTE'
            ? 'CREATE_FINAL_QUOTE'
            : WAITING_CUSTOMER.includes(order.status)
              ? 'NONE_WAITING_CUSTOMER'
              : IN_PRODUCTION.includes(order.status)
                ? 'NONE_IN_PRODUCTION'
                : 'NONE';
  const quote = order.currentQuote;
  const nextDeadline: AdminOrderDeadline | undefined =
    order.status === 'AWAITING_P1'
      ? {
          kind: 'P1_DUE',
          // All-NONE: from the accepted Final Quote; FP/SW: from the order (provisional quote).
          at: p1DeadlineFrom(
            quote?.acceptedAt ?? order.createdAt,
          ).toISOString(),
        }
      : order.status === 'AWAITING_FINAL_CONFIRMATION' && quote?.validUntil
        ? { kind: 'FINAL_QUOTE_EXPIRES', at: quote.validUntil.toISOString() }
        : undefined;
  const dueAmount =
    order.status === 'CANCELLED' || !quote
      ? 0
      : Math.max(Math.round(quote.totalAmount - order.paidAmount), 0);
  return { nextAction, ...(nextDeadline && { nextDeadline }), dueAmount };
}
