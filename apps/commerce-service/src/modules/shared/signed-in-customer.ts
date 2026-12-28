import { ForbiddenException } from '@nestjs/common';
import { parseVerifiedActor } from '@app/common';
import { DESIGN_REASONS, type VerifiedActor } from '@app/contracts';

export interface SignedInCustomer {
  /** The account, which owns the files it uploaded. */
  readonly userId: string;
  /** Owner of designs and engraving sources. */
  readonly customerId: string;
}

/** Designs and engraving sources are not for staff, and not for a guest, verified or not (DES-09). */
export function requireSignedInCustomer(
  actor: VerifiedActor,
): SignedInCustomer {
  const parsed = parseVerifiedActor(actor);
  if (parsed.kind !== 'USER' || !parsed.customerIdentityId) {
    throw new ForbiddenException(DESIGN_REASONS.CUSTOMER_ONLY);
  }
  return { userId: parsed.userId, customerId: parsed.customerIdentityId };
}
