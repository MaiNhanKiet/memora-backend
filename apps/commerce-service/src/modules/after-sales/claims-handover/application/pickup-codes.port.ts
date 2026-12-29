export const PICKUP_CODES = Symbol('PICKUP_CODES');

export interface KeptCode {
  readonly code: string;
  readonly expiresAt: Date;
}

/** `LOCKED`: this member of the staff sent too many wrong ones. */
export type CodeAnswer =
  | { readonly kind: 'FOUND'; readonly claimId: string }
  | { readonly kind: 'WRONG' }
  | { readonly kind: 'LOCKED' };

/** One code for a claim. All of it throws 503 when the codes cannot be reached. */
export interface PickupCodes {
  /** The code that is valid. Makes one when there is none. */
  show(claimId: string, days: number, now: Date): Promise<KeptCode>;
  /** The one before it ends. */
  renew(claimId: string, days: number, now: Date): Promise<KeptCode>;
  /** Undefined `code`: what was typed cannot be one. It counts as wrong. */
  check(code: string | undefined, staffUserId: string): Promise<CodeAnswer>;
  /** Uses it up. The code of another claim is a wrong one. */
  take(
    claimId: string,
    code: string | undefined,
    staffUserId: string,
  ): Promise<CodeAnswer>;
}
