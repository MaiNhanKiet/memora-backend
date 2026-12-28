import type { PaymentLink } from './payment-links.port';

export const DEPOSIT_LINK_STORE = Symbol('DEPOSIT_LINK_STORE');

/** The QR is not in the database: only here, and only while it can be paid. */
export interface DepositLinkStore {
  /** Undefined when it is lost, too. */
  get(paymentId: string): Promise<PaymentLink | undefined>;
  /** Never rejects: PayOS still knows the address of the link. */
  put(paymentId: string, link: PaymentLink, expiresAt: Date): Promise<void>;
}
