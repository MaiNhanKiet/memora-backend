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
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  RequireAnyPermissions,
  RequirePermissions,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { DeliveryGrpcClient } from '../../clients/delivery-grpc.client';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import {
  ApiActOnOwnDeliveryTrip,
  ApiCompleteDelivery,
  ApiRecordDeliveryCustody,
  ApiReportDeliveryFailed,
  ApiPrepareRedelivery,
  ApiVerifyDeliveryRecipient,
} from '../docs/delivery-trip.swagger';
import {
  CompleteDeliveryDto,
  DeliveryCustodyDto,
  OwnDeliveryTripActionDto,
  ReportDeliveryFailedDto,
  PrepareRedeliveryDto,
  VerifyDeliveryRecipientDto,
} from '../dto/delivery-trip.dto';
import {
  ApiAssignDelivery,
  ApiCreateDelivery,
  ApiListAssignedDeliveries,
  ApiListDeliveries,
} from '../docs/delivery.swagger';
import {
  AssignDeliveryDto,
  CreateDeliveryDto,
  ListAssignedDeliveriesQueryDto,
  ListDeliveriesQueryDto,
} from '../dto/delivery.dto';

const VIETNAM_CALENDAR = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

@ApiTags('fulfillment-delivery')
@Controller()
export class DeliveryController {
  constructor(
    private readonly client: DeliveryGrpcClient,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  @RequirePermissions(PERMISSIONS.RECIPIENT_VERIFY)
  @Post('fulfillment/deliveries/:deliveryId/recipient-verify')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiVerifyDeliveryRecipient()
  verifyRecipient(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
    @Body() body: VerifyDeliveryRecipientDto,
  ) {
    return this.client.verifyRecipient({
      ...body,
      deliveryId,
      actor: toVerifiedActor(user),
    });
  }

  @RequirePermissions(PERMISSIONS.HANDOVER_RECORD)
  @Post('fulfillment/deliveries/:deliveryId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiCompleteDelivery()
  complete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
    @Body() body: CompleteDeliveryDto,
  ) {
    return this.client.complete({
      ...body,
      deliveryId,
      actor: toVerifiedActor(user),
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_UPDATE)
  @Post('fulfillment/deliveries/:deliveryId/failed')
  @HttpCode(HttpStatus.OK)
  @ApiReportDeliveryFailed()
  reportFailed(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
    @Body() body: ReportDeliveryFailedDto,
  ) {
    return this.client.reportFailed({
      ...body,
      deliveryId,
      actor: toVerifiedActor(user),
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_REASSIGN)
  @Post('admin/fulfillment/deliveries/:deliveryId/redeliver')
  @HttpCode(HttpStatus.OK)
  @ApiPrepareRedelivery()
  prepareRedelivery(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
    @Body() body: PrepareRedeliveryDto,
  ) {
    return this.client.prepareRedelivery({
      ...body,
      deliveryId,
      actor: toVerifiedActor(user),
    });
  }

  @RequireAnyPermissions(
    PERMISSIONS.DELIVERY_DISPATCH,
    PERMISSIONS.DELIVERY_UPDATE,
  )
  @Post('fulfillment/deliveries/:deliveryId/dispatch')
  @HttpCode(HttpStatus.OK)
  @ApiRecordDeliveryCustody()
  async recordCustody(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
    @Body() body: DeliveryCustodyDto,
  ) {
    const permission =
      body.action === 'STAFF_RECEIVE'
        ? PERMISSIONS.DELIVERY_UPDATE
        : PERMISSIONS.DELIVERY_DISPATCH;
    if (!(await this.permissions.hasAllPermissions(user, [permission])))
      throw new ForbiddenException(
        'Permission does not match the custody action',
      );
    return this.client.recordCustody({
      ...body,
      deliveryId,
      actor: toVerifiedActor(user),
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_UPDATE)
  @Post('fulfillment/delivery-trips/:tripId/actions')
  @HttpCode(HttpStatus.OK)
  @ApiActOnOwnDeliveryTrip()
  actOnOwnTrip(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: OwnDeliveryTripActionDto,
  ) {
    return this.client.actOnOwnTrip({
      ...body,
      tripId,
      actor: toVerifiedActor(user),
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_ASSIGN)
  @Post('admin/fulfillment/deliveries')
  @ApiCreateDelivery()
  create(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: CreateDeliveryDto,
  ) {
    const { orderId, window, recipient, address } = body;
    return this.client.create({
      actor: toVerifiedActor(user),
      orderId,
      window,
      recipient,
      address,
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_ASSIGN)
  @Get('admin/fulfillment/deliveries')
  @ApiListDeliveries()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListDeliveriesQueryDto,
  ) {
    const { status, assignee, page = 1, limit = 20 } = query;
    const result = await this.client.list({
      actor: toVerifiedActor(user),
      status,
      assignee,
      page,
      limit,
    });
    return toPaginatedSuccessResponse({
      data: [...(result.deliveries ?? [])],
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit),
      },
    });
  }

  @Post('admin/fulfillment/deliveries/:deliveryId/assign')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.DELIVERY_ASSIGN)
  @ApiAssignDelivery()
  assign(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
    @Body() body: AssignDeliveryDto,
  ) {
    return this.client.assign({
      actor: toVerifiedActor(user),
      deliveryId,
      staffId: body.staffId,
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_ACCEPT)
  @Get('fulfillment/deliveries/assigned')
  @Header('Cache-Control', 'private, no-store')
  @ApiListAssignedDeliveries()
  async listAssigned(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListAssignedDeliveriesQueryDto,
  ) {
    const actor = toVerifiedActor(user);
    const now = new Date();
    const to = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);
    const [result, schedule] = await Promise.all([
      this.client.listAssigned({ actor, status: query.status }),
      this.client.listOwnTrips({
        actor,
        from: VIETNAM_CALENDAR.format(now),
        to: VIETNAM_CALENDAR.format(to),
      }),
    ]);
    return { deliveries: result.deliveries ?? [], trips: schedule.trips ?? [] };
  }
}
