import { ForbiddenException } from '@nestjs/common';
import { parseVerifiedActor } from '@app/common';
import { ORDER_REASONS, type VerifiedActor } from '@app/contracts';

/** `users.id` of a customer, or of a guest with a verified phone (ORD-18). Staff do not buy. */
export function requireBuyerId(actor: VerifiedActor): string {
  const parsed = parseVerifiedActor(actor);
  if (parsed.kind === 'GUEST_SESSION' || !parsed.customerIdentityId) {
    throw new ForbiddenException(ORDER_REASONS.CUSTOMER_ONLY);
  }
  return parsed.customerIdentityId;
}
