import type { PaidLink } from '../domain/paid-link';

export const PAYMENT_LINKS = Symbol('PAYMENT_LINKS');

export interface PaymentLink {
  /** Text of the VietQR, a payment instruction: never log it. */
  readonly qrCode?: string;
  readonly checkoutUrl: string;
}

/** What PayOS says about the link of a payment. */
export interface LinkState {
  readonly status: 'OPEN' | 'BUSY' | 'PAID' | 'CLOSED';
  readonly checkoutUrl: string;
  readonly paidVnd: bigint;
  /** Of the only transfer. */
  readonly transfer?: Transfer;
}

export interface Transfer {
  /** Of the bank, for people. Never a key: it can be 4 digits. */
  readonly transactionCode?: string;
  /** Absent when PayOS did not say it in a way that can be trusted. */
  readonly paidAt?: Date;
}

export interface PaidNotice extends Transfer {
  readonly requestCode: string;
  readonly amountVnd: bigint;
}

/**
 * The payment links of PayOS. Every call has a timeout and answers 503 `PAYMENT_UNAVAILABLE` when
 * the outcome is not known.
 */
export interface PaymentLinks {
  /** 503 when PayOS is not configured. Ask before anything is written. */
  requireConfigured(): void;
  create(request: {
    readonly requestCode: string;
    readonly amountVnd: bigint;
    /** At most 25 characters, on the bank statement. */
    readonly description: string;
    readonly expiresAt: Date;
    readonly returnUrl: string;
    readonly cancelUrl: string;
  }): Promise<PaymentLink>;
  /** Undefined: no link was ever made. */
  find(requestCode: string): Promise<LinkState | undefined>;
  /** With the bank accounts that paid it, only for a refund. Undefined: no link was ever made. */
  findPaid(requestCode: string): Promise<PaidLink | undefined>;
  cancel(requestCode: string, reason: string): Promise<LinkState | undefined>;
  /** Undefined: signed, but not about a payment. 400 `PAYOS_WEBHOOK_INVALID` without a signature. */
  readNotice(dataJson: string, signature: string): PaidNotice | undefined;
}
