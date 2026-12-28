export const PAYOUT_CLAIMS = Symbol('PAYOUT_CLAIMS');

/** Keeps instances from asking about the same payout, and says when it is asked for again. */
export interface PayoutClaims {
  /** False: it was taken less than `forMs` ago. */
  take(key: string, forMs: number): Promise<boolean>;
}
