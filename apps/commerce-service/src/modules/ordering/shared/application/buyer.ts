import { ForbiddenException } from '@nestjs/common';
import { parseVerifiedActor } from '@app/common';
import { ORDER_REASONS, type VerifiedActor } from '@app/contracts';

export interface Buyer {
  /** `users.id`: owner of the cart and of the orders. */
  readonly customerId: string;
  readonly isGuest: boolean;
}

/** A customer or a guest with a verified email (ORD-18). Staff cannot order. */
export function requireBuyer(actor: VerifiedActor): Buyer {
  const parsed = parseVerifiedActor(actor);
  if (parsed.kind === 'GUEST_SESSION' || !parsed.customerIdentityId) {
    throw new ForbiddenException(ORDER_REASONS.CUSTOMER_ONLY);
  }
  return {
    customerId: parsed.customerIdentityId,
    isGuest: parsed.kind === 'VERIFIED_GUEST',
  };
}
