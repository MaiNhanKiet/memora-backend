import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { ORDER_REASONS, PERMISSIONS, type VerifiedActor } from '@app/contracts';
import type { GatewayGuest } from '../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../common/grpc/verified-actor';
import { IamGrpcClient } from '../../iam/clients/iam-grpc.client';
import { IamGrpcPermissionResolver } from '../../iam/authorization/iam-grpc-permission.resolver';

/**
 * Who changes an order: a guest with a verified phone, or an account with `order.create`. A route
 * with `@AllowGuest` cannot have `@RequirePermissions`, because a guest has no permissions.
 */
@Injectable()
export class OrderBuyers {
  constructor(
    private readonly permissions: IamGrpcPermissionResolver,
    private readonly iam: IamGrpcClient,
  ) {}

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

  /** For a new order: a guest also leaves an email, where the messages about it go. */
  async requireWithContact(
    user: AuthenticatedPrincipal | undefined,
    guest: GatewayGuest | undefined,
    guestEmail: string | undefined,
  ): Promise<VerifiedActor> {
    const actor = await this.require(user, guest);
    if (user || !actor.customerIdentityId) return actor;
    if (!guestEmail) {
      throw new BadRequestException(ORDER_REASONS.GUEST_EMAIL_REQUIRED);
    }
    await this.iam.setGuestEmail({
      guestUserId: actor.customerIdentityId,
      email: guestEmail,
    });
    return actor;
  }
}
