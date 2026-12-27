import type { AuthenticatedPrincipal } from '@app/auth';

export type GatewayAuthenticatedPrincipal = AuthenticatedPrincipal & {
  readonly accessCredential: string;
  readonly emailVerified: boolean;
  readonly tokenId: string;
  /** `users.id` of a customer account until every service moves to V3; absent for staff. */
  readonly customerIdentityId?: string;
};

export function hasAccessCredential(
  principal: AuthenticatedPrincipal,
): principal is GatewayAuthenticatedPrincipal {
  return (
    'accessCredential' in principal &&
    typeof principal.accessCredential === 'string' &&
    principal.accessCredential.length > 0
  );
}
