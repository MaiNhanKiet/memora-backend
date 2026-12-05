import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { AllowGuest } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { PickupCustomerAccess } from '../services/pickup-customer-access.service';
import { PickupHandoverGrpcClient } from '../../clients/pickup-handover-grpc.client';
import {
  ApiCompletePickup,
  ApiCreatePickupSession,
  ApiReadPickupSession,
  ApiReadPickupStatus,
  ApiVerifyPickup,
} from '../docs/pickup-handover.swagger';
import {
  CompletePickupDto,
  CreatePickupSessionDto,
  VerifyPickupRecipientDto,
} from '../dto/pickup-handover.dto';

@ApiTags('fulfillment-pickup')
@Controller()
export class PickupHandoverController {
  constructor(
    private readonly client: PickupHandoverGrpcClient,
    private readonly access: PickupCustomerAccess,
  ) {}

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Post('admin/fulfillment/handover-sessions')
  @ApiCreatePickupSession()
  create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreatePickupSessionDto,
  ) {
    return this.client.createPickupHandoverSession({
      actor: toVerifiedActor(user),
      orderId: body.orderId,
      expectedSessionId: body.expectedSessionId,
      reason: body.reason,
    });
  }

  @AllowGuest({ verified: true })
  @Get('fulfillment/handover-sessions/:sessionId')
  @Header('Cache-Control', 'no-store')
  @ApiReadPickupSession()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    await this.access.requirePermission(user, PERMISSIONS.ORDER_READ_OWN);
    return this.client.getPickupHandoverSession({
      actor: toActorFromUserOrGuest(user, guest),
      sessionId,
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Post('fulfillment/handover-sessions/:sessionId/verify')
  @HttpCode(HttpStatus.OK)
  @ApiVerifyPickup()
  verify(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: VerifyPickupRecipientDto,
  ) {
    return this.client.verifyPickupRecipient({
      actor: toVerifiedActor(user),
      sessionId,
      qrToken: body.qrToken,
    });
  }

  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Post('fulfillment/handover-sessions/:sessionId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiCompletePickup()
  complete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: CompletePickupDto,
  ) {
    return this.client.completePickupHandover({
      actor: toVerifiedActor(user),
      sessionId,
      ringItemIds: body.ringItemIds,
      notes: body.notes,
    });
  }

  @AllowGuest({ verified: true })
  @Get('orders/:orderId/handover')
  @ApiReadPickupStatus()
  async status(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    await this.access.requirePermission(user, PERMISSIONS.ORDER_READ_OWN);
    return this.client.getPickupHandoverStatus({
      actor: toActorFromUserOrGuest(user, guest),
      orderId,
    });
  }
}
