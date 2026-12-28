export const DEPOSIT_CLAIMS = Symbol('DEPOSIT_CLAIMS');

/**
 * Which instance works on an expired deposit now. It only saves calls to PayOS: the locks in the
 * database decide what happens to the order.
 */
export interface DepositClaims {
  /** False: another instance has it, or tried it a moment ago. */
  take(paymentId: string): Promise<boolean>;
}
