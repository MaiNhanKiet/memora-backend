import type { PayoutSnapshot } from '../domain/refund-payout-status';

/**
 * C3 (WP10): PayOS Payout ("chi ho") channel, separate from the payment collection channel
 * (`PAYOS_GATEWAY`). Implemented with `@payos/node` in infrastructure; nothing else uses the SDK.
 */
export const PAYOUT_GATEWAY = Symbol('PAYOUT_GATEWAY');

export interface PayoutRequest {
  readonly referenceId: string;
  readonly amount: number;
  readonly description: string;
  readonly toBin: string;
  readonly toAccountNumber: string;
}

export interface PayoutBalance {
  readonly balance: number;
  readonly currency: string;
  /** payout-wallet-and-reconcile: the wallet holder and the last 4 digits only. */
  readonly accountName?: string;
  readonly accountLast4?: string;
}

export interface PayoutGateway {
  /** All three PAYOS_PAYOUT_* keys are set: status reads (refresh, worker) are possible. */
  readonly configured: boolean;
  /** Configured and COMMERCE_PAYOS_PAYOUT_ENABLED: new payouts may be created. */
  readonly enabled: boolean;
  balance(): Promise<PayoutBalance>;
  /** Fee quote only (`estimateCredit`); never creates a payout. */
  estimateFee(request: PayoutRequest): Promise<number>;
  /**
   * Sends one payout. Throws `PayoutRejectedError` when PayOS answered that it did not accept
   * the request; any other error leaves the outcome unknown.
   */
  create(
    request: PayoutRequest,
    idempotencyKey: string,
  ): Promise<PayoutSnapshot>;
  get(providerPayoutId: string): Promise<PayoutSnapshot>;
  /** The payout with this reference id, or undefined when PayOS has none (yet). */
  findByReference(referenceId: string): Promise<PayoutSnapshot | undefined>;
}

/** PayOS answered and did not create the payout (validation, auth or rate limit). */
export class PayoutRejectedError extends Error {
  constructor(
    readonly code: string,
    readonly providerStatus?: number,
  ) {
    super('PayOS rejected the payout request');
    this.name = 'PayoutRejectedError';
  }
}
