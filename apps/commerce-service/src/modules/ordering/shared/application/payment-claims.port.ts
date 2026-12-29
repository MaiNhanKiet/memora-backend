export const PAYMENT_CLAIMS = Symbol('PAYMENT_CLAIMS');

/**
 * Which instance works on an expired payment now. It only saves calls to PayOS: the locks in the
 * database decide what happens to the order.
 */
export interface PaymentClaims {
  /** False: another instance has it, or tried it a moment ago. */
  take(paymentId: string): Promise<boolean>;
}
