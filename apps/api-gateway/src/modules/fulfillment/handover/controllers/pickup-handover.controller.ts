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
import {
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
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
  constructor(private readonly client: PickupHandoverGrpcClient) {}

  @Post('admin/fulfillment/handover-sessions')
  @Roles('STORE_STAFF')
  @RequirePermissions(PERMISSIONS.HANDOVER_RECORD)
  @ApiCreatePickupSession()
  create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreatePickupSessionDto,
  ) {
    return this.client.createPickupHandoverSession({
      actor: toVerifiedActor(user),
      orderId: body.orderId,
    });
  }

  @Get('fulfillment/handover-sessions/:sessionId')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions(PERMISSIONS.ORDER_READ_OWN)
  @ApiReadPickupSession()
  get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.client.getPickupHandoverSession({
      actor: toVerifiedActor(user),
      sessionId,
    });
  }

  @Post('fulfillment/handover-sessions/:sessionId/verify')
  @HttpCode(HttpStatus.OK)
  @Roles('STORE_STAFF')
  @RequirePermissions(PERMISSIONS.RECIPIENT_VERIFY)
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

  @Post('fulfillment/handover-sessions/:sessionId/complete')
  @HttpCode(HttpStatus.OK)
  @Roles('STORE_STAFF')
  @RequirePermissions(PERMISSIONS.HANDOVER_RECORD)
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

  @Get('orders/:orderId/handover')
  @RequirePermissions(PERMISSIONS.ORDER_READ_OWN)
  @ApiReadPickupStatus()
  status(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.client.getPickupHandoverStatus({
      actor: toVerifiedActor(user),
      orderId,
    });
  }
}
