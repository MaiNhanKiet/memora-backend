import {
  Body,
  Controller,
  HttpCode,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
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
import { PickupCustomerAccess } from '../../handover/services/pickup-customer-access.service';
import { PickupHandoverGrpcClient } from '../../clients/pickup-handover-grpc.client';
import {
  ApiSetDeliveryAppointment,
  ApiSetPickupAppointment,
  ApiDeliveryChange,
  ApiListDeliveryChanges,
  ApiRespondDeliveryWindow,
  ApiListPickupDay,
} from '../docs/pickup-appointment.swagger';
import {
  ListPickupDayQueryDto,
  type PickupDayDto,
} from '../dto/pickup-day.dto';
import {
  SetDeliveryAppointmentDto,
  SetManagedPickupAppointmentDto,
  SetPickupAppointmentDto,
  RequestDeliveryChangeDto,
  DecideDeliveryChangeDto,
  RespondDeliveryWindowDto,
} from '../dto/pickup-appointment.dto';

@ApiTags('fulfillment-pickup')
@Controller()
export class PickupAppointmentsController {
  constructor(
    private readonly client: PickupHandoverGrpcClient,
    private readonly access: PickupCustomerAccess,
  ) {}

  // Day view (2026-12-11): Store pickups of one date for the Manager / Store Staff "Today" list.
  @RequirePermissions(PERMISSIONS.PICKUP_HANDOVER)
  @Get('admin/fulfillment/pickup-appointments')
  @ApiListPickupDay()
  async listPickupDay(
    @Query() query: ListPickupDayQueryDto,
  ): Promise<PickupDayDto> {
    const result = await this.client.listPickupDay({
      date: query.date,
      page: query.page ?? 1,
      limit: query.limit ?? 20,
    });
    return { ...result, items: result.items ?? [] };
  }

  @AllowGuest({ verified: true })
  @Post('orders/:orderId/delivery-appointment/change-requests')
  @ApiDeliveryChange()
  async requestDeliveryChange(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: RequestDeliveryChangeDto,
  ) {
    await this.access.requirePermission(
      principal,
      PERMISSIONS.FULFILLMENT_PREFERENCE_UPDATE_OWN,
    );
    return this.client.requestDeliveryChange({
      ...body,
      orderId,
      actor: toActorFromUserOrGuest(principal, guest),
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_REASSIGN)
  @Get('admin/orders/:orderId/delivery-change-requests')
  @ApiListDeliveryChanges()
  listDeliveryChanges(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.client.listDeliveryChanges({
      orderId,
      actor: toVerifiedActor(principal),
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_REASSIGN)
  @Post('admin/orders/:orderId/delivery-change-requests/:requestId/decision')
  @HttpCode(HttpStatus.OK)
  @ApiDeliveryChange(true)
  decideDeliveryChange(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: DecideDeliveryChangeDto,
  ) {
    return this.client.decideDeliveryChange({
      ...body,
      orderId,
      requestId,
      actor: toVerifiedActor(principal),
    });
  }

  @AllowGuest({ verified: true })
  @Put('orders/:orderId/delivery-appointment')
  @ApiSetDeliveryAppointment()
  async setOwnDelivery(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: SetDeliveryAppointmentDto,
  ) {
    await this.access.requirePermission(
      principal,
      PERMISSIONS.FULFILLMENT_PREFERENCE_UPDATE_OWN,
    );
    return this.client.setOwnDeliveryAppointment({
      ...body,
      actor: toActorFromUserOrGuest(principal, guest),
      orderId,
    });
  }

  @AllowGuest({ verified: true })
  @Post('orders/:orderId/delivery-appointment/window-response')
  @HttpCode(HttpStatus.OK)
  @ApiRespondDeliveryWindow()
  async respondDeliveryWindow(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: RespondDeliveryWindowDto,
  ) {
    // A write by the order owner, same permission as choosing the delivery date.
    await this.access.requirePermission(
      principal,
      PERMISSIONS.FULFILLMENT_PREFERENCE_UPDATE_OWN,
    );
    return this.client.respondDeliveryWindow({
      ...body,
      orderId,
      actor: toActorFromUserOrGuest(principal, guest),
    });
  }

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
