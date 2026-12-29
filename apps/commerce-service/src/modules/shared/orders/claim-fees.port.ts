import type { DepositPayment } from '@app/contracts';

export const CLAIM_FEES = Symbol('CLAIM_FEES');

export interface ClaimFeeRequest {
  readonly claimId: string;
  /** The person who pays. Absent for the staff: a claim of somebody else is not found. */
  readonly requesterId?: string;
  readonly actorUserId: string;
  readonly returnUrl: string;
  readonly cancelUrl: string;
}

/** Ordering takes the money of a claim. No lock may be held. */
export interface ClaimFees {
  /**
   * The QR of the whole fee, the same one as long as it is open. Refused with a code of CLAIM_REASONS; 503
   * when PayOS does not answer.
   */
  open(request: ClaimFeeRequest): Promise<DepositPayment>;
}
