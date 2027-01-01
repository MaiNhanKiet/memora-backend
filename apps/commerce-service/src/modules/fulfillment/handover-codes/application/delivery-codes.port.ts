export const DELIVERY_CODES = Symbol('DELIVERY_CODES');

export type CodeCheck =
  | { readonly kind: 'RIGHT' | 'MISSING' | 'LOCKED' }
  /** This try was the last one: tell the Manager, it is said once for a code. */
  | { readonly kind: 'LOCKED_NOW' }
  | { readonly kind: 'WRONG'; readonly triesLeft: number };

/**
 * The code that proves the customer has the rings (FUL-07), one for each delivery. It is kept until the end
 * of the next day and nowhere else: not in the database, a log, a notice or an answer to the staff. 503
 * `DELIVERY_CODES_UNAVAILABLE` when it cannot be reached; no try is counted then.
 */
export interface DeliveryCodes {
  /** The one there is, or a new one. Nothing while it is locked. */
  show(deliveryId: string, now: Date): Promise<string | undefined>;
  /** Another one, with no wrong tries. */
  renew(deliveryId: string, now: Date): Promise<void>;
  /** One step: tries at the same time are counted one after the other. */
  check(deliveryId: string, code: string, maxTries: number): Promise<CodeCheck>;
  /** Never rejects: undefined when it cannot be asked now. */
  isLocked(deliveryId: string): Promise<boolean | undefined>;
  /** Never rejects: without its delivery on the way a code opens nothing. */
  drop(deliveryId: string): Promise<void>;
}
