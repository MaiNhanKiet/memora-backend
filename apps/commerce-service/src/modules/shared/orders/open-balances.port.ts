export const OPEN_BALANCES = Symbol('OPEN_BALANCES');

/** The QR of a balance that can still be paid. */
export interface OpenBalance {
  readonly orderId: string;
  readonly paymentId: string;
  readonly requestCode: string;
}

/** Ordering ends the QR of a balance, also for the other domains. No lock may be held. */
export interface OpenBalances {
  /**
   * Afterwards nobody can pay it. PAID: money came for it, now or before, and it counts. 503 while PayOS
   * cannot say; nothing has changed then.
   */
  close(
    balance: OpenBalance,
    reason: string,
    now: Date,
  ): Promise<'PAID' | 'CLOSED'>;
}
