import { Body, Controller, Param, ParseUUIDPipe, Put } from '@nestjs/common';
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
import { PickupCustomerAccess } from '../../handover/services/pickup-customer-access.service';
import { PickupHandoverGrpcClient } from '../../clients/pickup-handover-grpc.client';
import { ApiSetPickupAppointment } from '../docs/pickup-appointment.swagger';
import {
  SetManagedPickupAppointmentDto,
  SetPickupAppointmentDto,
} from '../dto/pickup-appointment.dto';

@ApiTags('fulfillment-pickup')
@Controller()
export class PickupAppointmentsController {
  constructor(
    private readonly client: PickupHandoverGrpcClient,
    private readonly access: PickupCustomerAccess,
  ) {}

  @AllowGuest({ verified: true })
  @Put('orders/:orderId/pickup-appointment')
  @ApiSetPickupAppointment()
  async setOwn(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: SetPickupAppointmentDto,
  ) {
    await this.access.requirePermission(
      principal,
      PERMISSIONS.FULFILLMENT_PREFERENCE_UPDATE_OWN,
    );
    return this.client.setOwnPickupAppointment({
      actor: toActorFromUserOrGuest(principal, guest),
      orderId,
      date: body.date,
      ...this.expectation(body),
    });
  }

  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Put('admin/orders/:orderId/pickup-appointment')
  @ApiSetPickupAppointment()
  setManaged(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: SetManagedPickupAppointmentDto,
  ) {
    return this.client.setManagedPickupAppointment({
      actor: toVerifiedActor(principal),
      orderId,
      date: body.date,
      reason: body.reason,
      ...this.expectation(body),
    });
  }

  private expectation(body: SetPickupAppointmentDto) {
    return body.expectedAppointmentId === null
      ? { expectUnscheduled: true }
      : { expectedAppointmentId: body.expectedAppointmentId };
  }
}
