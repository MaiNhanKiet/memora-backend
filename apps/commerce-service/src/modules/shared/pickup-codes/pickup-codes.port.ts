export interface KeptCode {
  readonly code: string;
  readonly expiresAt: Date;
}

/** `LOCKED`: this member of the staff sent too many wrong ones. */
export type CodeAnswer =
  | { readonly kind: 'FOUND'; readonly id: string }
  | { readonly kind: 'WRONG' }
  | { readonly kind: 'LOCKED' };

/**
 * One code for each claim, or each order: whoever shows it gets the rings. All of it throws 503 when the codes
 * cannot be reached.
 */
export interface PickupCodes {
  /** The code that is valid. Makes one when there is none. */
  show(id: string, days: number, now: Date): Promise<KeptCode>;
  /** The one before it ends. */
  renew(id: string, days: number, now: Date): Promise<KeptCode>;
  /** Undefined `code`: what was typed cannot be one. It counts as wrong. */
  check(code: string | undefined, staffUserId: string): Promise<CodeAnswer>;
  /** Uses it up. The code of another one is a wrong one. */
  take(
    id: string,
    code: string | undefined,
    staffUserId: string,
  ): Promise<CodeAnswer>;
}
