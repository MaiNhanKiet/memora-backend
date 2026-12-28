import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { AllowGuest } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import { ApiListMyRefundDestinations } from '../../payments/docs/refund-payouts.swagger';
import {
  ApiOrderCancellation,
  ApiOrderCancellationDetail,
  ApiResumeOrderCancellation,
} from '../docs/order-cancellation.swagger';
import {
  CustomerCancellationRequestDto,
  DecideCancellationDto,
} from '../dto/order-cancellation.dto';

/** Not in V3 yet: these still ask the old ordering service. */
@ApiTags('commerce-orders')
@Controller('orders/:orderId')
export class OrderCancellationsController {
  constructor(
    private readonly orderingClient: OrderingGrpcClient,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  @AllowGuest({ verified: true })
  @Post('cancel-requests')
  @HttpCode(HttpStatus.OK)
  @ApiOrderCancellation(
    'Request cancellation (All-NONE after the Production Lock, or FP/SW after P1 and before it)',
  )
  async cancelOrderRequest(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CustomerCancellationRequestDto,
  ) {
    await this.requireCancelPermission(principal);
    return this.orderingClient.requestOrderCancellation({
      actor: toActorFromUserOrGuest(principal, guest),
      orderId,
      reason: body.reason,
      refundDestinationTransactionId: body.refundDestinationTransactionId,
    });
  }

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

@ApiTags('commerce-admin-orders')
@Controller('admin/orders/:orderId/cancel-requests/:requestId')
@Roles('MANAGER')
@RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
export class AdminOrderCancellationsController {
  constructor(private readonly orderingClient: OrderingGrpcClient) {}

  @Post('decision')
  @HttpCode(HttpStatus.OK)
  @ApiOrderCancellation(
    'Approve or reject a cancellation request (after the Production Lock, or FP/SW before it)',
  )
  decideCancellation(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: DecideCancellationDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.decideOrderCancellation({
      actor: toVerifiedActor(user),
      orderId,
      requestId,
      ...body,
    });
  }

  @Post('resume')
  @HttpCode(HttpStatus.OK)
  @ApiResumeOrderCancellation()
  resumeCancellation(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.resumeOrderCancellation({
      actor: toVerifiedActor(user),
      orderId,
      requestId,
    });
  }

  @Get()
  @ApiOrderCancellationDetail()
  async getCancellation(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const { summary, ...progress } =
      await this.orderingClient.getOrderCancellation({
        actor: toVerifiedActor(user),
        orderId,
        requestId,
      });
    return { ...summary, ...progress };
  }
}
