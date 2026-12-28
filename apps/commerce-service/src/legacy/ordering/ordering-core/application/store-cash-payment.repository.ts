import type { StoreCashPaymentResponse } from '@app/contracts';

export const STORE_CASH_PAYMENT_REPOSITORY = Symbol(
  'STORE_CASH_PAYMENT_REPOSITORY',
);

export interface StoreCashPaymentCommand {
  readonly orderId: string;
  /** Idempotency key and payment transaction id. */
  readonly requestId: string;
  readonly amount: number;
  readonly note?: string;
  readonly recordedByUserId: string;
}

export interface StoreCashPaymentRepository {
  /**
   * Under the order lock: replays by request id, checks that the order is an All-NONE PICKUP
   * order owing exactly `amount`, then stores a SUCCEEDED STORE_CASH payment and queues the
   * receipt and invoice jobs.
   */
  record(command: StoreCashPaymentCommand): Promise<StoreCashPaymentResponse>;
}
