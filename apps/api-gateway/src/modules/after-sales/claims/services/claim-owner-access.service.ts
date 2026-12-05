import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS, type VerifiedActor } from '@app/contracts';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';

/**
 * Actor of the customer-side claim routes. These routes are `@AllowGuest({ verified: true })`,
 * and the Gateway refuses `@AllowGuest` together with `@RequirePermissions` (fail closed), so
 * `CLAIM_SUBMIT_OWN` is checked here for a signed-in user. A verified guest has no role and is
 * limited to the claims of their own customer identity, enforced by the owning service.
 */
@Injectable()
export class ClaimOwnerAccessService {
  constructor(private readonly permissions: IamGrpcPermissionResolver) {}

  async actorFor(
    user: AuthenticatedPrincipal | undefined,
    guest: GatewayGuest | undefined,
  ): Promise<VerifiedActor> {
    if (
      user !== undefined &&
      !(await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.CLAIM_SUBMIT_OWN,
      ]))
    ) {
      throw new ForbiddenException('Claim permission is required');
    }
    return toActorFromUserOrGuest(user, guest);
  }
}
