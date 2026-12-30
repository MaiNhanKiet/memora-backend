import { ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { ORDER_REASONS, PERMISSIONS, type VerifiedActor } from '@app/contracts';
import type { GatewayGuest } from '../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../common/grpc/verified-actor';
import { IamGrpcPermissionResolver } from '../../iam/authorization/iam-grpc-permission.resolver';

/**
 * Who changes an order: a guest with a verified email, or an account with `order.create`. A route
 * with `@AllowGuest` cannot have `@RequirePermissions`, because a guest has no permissions.
 */
@Injectable()
export class OrderBuyers {
  constructor(private readonly permissions: IamGrpcPermissionResolver) {}

  async require(
    user: AuthenticatedPrincipal | undefined,
    guest: GatewayGuest | undefined,
  ): Promise<VerifiedActor> {
    if (
      user &&
      !(await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.ORDER_CREATE,
      ]))
    ) {
      throw new ForbiddenException(ORDER_REASONS.CUSTOMER_ONLY);
    }
    return toActorFromUserOrGuest(user, guest);
  }
}
