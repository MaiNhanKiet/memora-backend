import { SetMetadata } from '@nestjs/common';

export const REQUIRES_GUEST_ORDER_SYNC = 'gateway:requires-guest-order-sync';

/**
 * Plan iam-guest-order-sync 5.2: a purchase entry point that must not run while the
 * signed-in customer still has to sync earlier guest orders (add to cart, claim a guest
 * cart, validate checkout, create an order). `GuestOrderSyncInterceptor` answers
 * 409 GUEST_ORDER_SYNC_REQUIRED for such a principal. Guests (no bearer token) and
 * accounts that are not pending are unaffected. Routes that need the customer identity
 * do not need this mark: their "no customer identity" error is translated centrally.
 * Document the 409 in the route's own Swagger 409 entry (one entry per status).
 */
export const RequiresGuestOrderSync = () =>
  SetMetadata(REQUIRES_GUEST_ORDER_SYNC, true);
