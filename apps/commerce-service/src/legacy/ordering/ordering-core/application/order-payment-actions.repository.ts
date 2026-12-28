import type { OrderPaymentAttentionReason } from '@app/contracts';
import type { OrderingPaymentTransactionRecord } from './ordering.repository';

export const ORDER_PAYMENT_ACTIONS_REPOSITORY = Symbol(
  'ORDER_PAYMENT_ACTIONS_REPOSITORY',
);

export interface OrderPaymentAction {
  readonly orderId: string;
  readonly claimId: string;
  readonly status: 'AWAITING_P1' | 'AWAITING_P2';
  readonly retryCount: number;
}

export interface OrderPaymentActionsRepository {
  claimNext(): Promise<OrderPaymentAction | undefined>;
  nextRunAt(): Promise<Date | undefined>;
  readDepositAttempts(
    action: OrderPaymentAction,
  ): Promise<OrderingPaymentTransactionRecord[]>;
  /** EXPIRED: this call moved the order to EXPIRED_UNPAID and recorded ORDER_PAYMENT_EXPIRED in the outbox (same transaction). */
  settleDeposit(
    action: OrderPaymentAction,
    lookup?: { unpaidAttemptIds: readonly string[]; nextRetryAt?: Date },
  ): Promise<'CHECK_PAYOS' | 'AUTHORIZE' | 'DONE' | 'EXPIRED'>;
  finish(
    action: OrderPaymentAction,
    options?: {
      runAt?: Date;
      reason?: OrderPaymentAttentionReason;
      retryCount?: number;
    },
  ): Promise<void>;
}
