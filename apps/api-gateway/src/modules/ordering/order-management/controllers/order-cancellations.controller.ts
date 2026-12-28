import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { AllowGuest } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import { ApiListMyRefundDestinations } from '../../payments/docs/refund-payouts.swagger';

/** Not in V3 yet: this still asks the old ordering service. */
@ApiTags('commerce-orders')
@Controller('orders/:orderId')
export class OrderCancellationsController {
  constructor(
    private readonly orderingClient: OrderingGrpcClient,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  // C3 (WP10): accounts that paid my order, to choose where a cancellation refund goes.
  @AllowGuest({ verified: true })
  @Header('Cache-Control', 'private, no-store')
  @Get('refund-destinations')
  @ApiListMyRefundDestinations()
  async listRefundDestinations(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    await this.requireCancelPermission(principal);
    return this.orderingClient.listMyRefundDestinations({
      actor: toActorFromUserOrGuest(principal, guest),
      orderId,
    });
  }

  private async requireCancelPermission(
    user: AuthenticatedPrincipal | undefined,
  ) {
    if (
      user &&
      !(await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.ORDER_CANCEL_REQUEST_OWN,
      ]))
    )
      throw new ForbiddenException('Order cancellation is forbidden');
  }
}
