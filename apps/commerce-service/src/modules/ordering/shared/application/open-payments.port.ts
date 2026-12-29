export const OPEN_PAYMENTS = Symbol('OPEN_PAYMENTS');

export interface OpenPayments {
  /** It is still PENDING with this code. */
  isOpen(paymentId: string, requestCode: string): Promise<boolean>;
  /** PayOS closed the link of an open payment: the next one needs another code. */
  renewCode(
    paymentId: string,
    requestCode: string,
    now: Date,
  ): Promise<string | undefined>;
}
