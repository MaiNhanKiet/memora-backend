import type { OrderPaymentStatus, OrderPaymentType } from '@app/contracts';
import type { PaymentRecord } from '../domain/payment-record';
import type { Period } from '../domain/vietnam-period';

export const PAYMENT_RECORDS = Symbol('PAYMENT_RECORDS');

export interface PaymentFilter extends Period {
  readonly type?: OrderPaymentType;
  readonly status?: OrderPaymentStatus;
  /** Part of the order code or of the transaction code. */
  readonly search?: string;
}

export interface Total {
  readonly count: number;
  readonly amountVnd: bigint;
}

export interface PaymentRecords {
  find(paymentId: string): Promise<PaymentRecord | undefined>;
  /** Newest first: when the money came or went, or when the row was made. */
  list(
    filter: PaymentFilter,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ items: PaymentRecord[]; total: number }>;
  /** Payments that succeeded in a period. */
  totals(period: Period): Promise<ReadonlyMap<OrderPaymentType, Total>>;
  /** Refunds that are open now. */
  openRefunds(): Promise<{ readonly toSend: Total; readonly sent: Total }>;
  /** Refunds that were sent and have no result yet, the oldest first. */
  listSent(limit: number): Promise<PaymentRecord[]>;
}
