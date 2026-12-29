import { parseVerifiedActor } from '@app/common';
import { CLAIM_REASONS, type VerifiedActor } from '@app/contracts';
import { Refusal } from '../../../shared/refusal';

export interface Claimant {
  /** `users.id`: requester of the claims, and buyer of the orders. */
  readonly userId: string;
  readonly isGuest: boolean;
}

/** An account or a guest with a verified phone or email. Staff ask for nothing here. */
export function requireClaimant(actor: VerifiedActor): Claimant {
  const parsed = parseVerifiedActor(actor);
  if (parsed.kind === 'GUEST_SESSION' || !parsed.customerIdentityId) {
    throw new Refusal(CLAIM_REASONS.CUSTOMER_ONLY);
  }
  return {
    userId: parsed.customerIdentityId,
    isGuest: parsed.kind === 'VERIFIED_GUEST',
  };
}

/** Only an account asks online (AFT-01). */
export function requireAccount(actor: VerifiedActor): Claimant {
  const claimant = requireClaimant(actor);
  if (claimant.isGuest) throw new Refusal(CLAIM_REASONS.CUSTOMER_ONLY);
  return claimant;
}
