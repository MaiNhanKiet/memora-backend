import type { PayoutReport } from '../domain/payout';

export const PAYOUTS = Symbol('PAYOUTS');

export interface PayoutOrder {
  readonly reference: string;
  /** PayOS makes one payout for one key. */
  readonly idempotencyKey: string;
  readonly amountVnd: bigint;
  /** At most 25 characters, on the bank statement. */
  readonly description: string;
  readonly bankBin: string;
  readonly accountNumber: string;
}

export type PayoutAnswer =
  | { readonly kind: 'ANSWERED'; readonly report: PayoutReport }
  /** For certain: PayOS made no payout. */
  | { readonly kind: 'REJECTED'; readonly reason: string }
  /** It may exist. Ask with `find`, never send it again. */
  | { readonly kind: 'UNKNOWN' };

export interface PayoutAccountState {
  readonly balanceVnd: bigint;
  readonly accountName?: string;
  readonly accountLast4?: string;
}

/** The payouts of PayOS, with keys of their own. */
export interface Payouts {
  /** Configured and switched on. Asking about a payout works without the switch. */
  canSend(): boolean;
  /** Moves money. Called once per refund, after `RefundRepository.begin` was committed. */
  send(order: PayoutOrder): Promise<PayoutAnswer>;
  /**
   * Undefined: PayOS says it has no such payout. 503 `PAYOUT_UNAVAILABLE` for everything that is not
   * a clear answer, as the two below.
   */
  find(payout: {
    readonly reference: string;
    readonly payoutId?: string;
  }): Promise<PayoutReport | undefined>;
  account(): Promise<PayoutAccountState>;
  estimateFee(
    order: Pick<PayoutOrder, 'amountVnd' | 'bankBin' | 'accountNumber'>,
  ): Promise<bigint>;
}
