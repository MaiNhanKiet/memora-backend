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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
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
  ApiGetDispatchManifest,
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
  ApiGetOwnDelivery,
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
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 3 * 1024 * 1024, files: 1 },
    }),
  )
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiRecordDeliveryCustody()
  async recordCustody(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
    @Body() body: DeliveryCustodyDto,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string },
  ) {
    let reporterScope: 'STORE' | 'SHIPPER' | undefined;
    if (body.action === 'REPORT_DISPATCH_EXCEPTION') {
      if (
        await this.permissions.hasAllPermissions(user, [
          PERMISSIONS.DELIVERY_DISPATCH,
        ])
      )
        reporterScope = 'STORE';
      else if (
        await this.permissions.hasAllPermissions(user, [
          PERMISSIONS.DELIVERY_UPDATE,
        ])
      )
        reporterScope = 'SHIPPER';
    }
    const permission =
      body.action === 'STAFF_RECEIVE'
        ? PERMISSIONS.DELIVERY_UPDATE
        : PERMISSIONS.DELIVERY_DISPATCH;
    if (
      !reporterScope &&
      !(await this.permissions.hasAllPermissions(user, [permission]))
    )
      throw new ForbiddenException(
        'Permission does not match the custody action',
      );
    return this.client.recordCustody({
      ...body,
      reporterScope,
      evidenceBytes: file?.buffer,
      evidenceContentType: file?.mimetype,
      deliveryId,
      actor: toVerifiedActor(user),
    });
  }

  @RequirePermissions(PERMISSIONS.DELIVERY_DISPATCH)
  @Get('fulfillment/delivery-trips/:tripId/dispatch-manifest')
  @Header('Cache-Control', 'no-store')
  @ApiGetDispatchManifest()
  getDispatchManifest(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ) {
    return this.client.getDispatchManifest({
      tripId,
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
        total: result.total ?? 0,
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
    const dashboard = await this.client.getOwnDashboard({
      actor,
      from: VIETNAM_CALENDAR.format(now),
      to: VIETNAM_CALENDAR.format(to),
      status: query.status,
    });
    return {
      deliveries: dashboard.deliveries ?? [],
      trips: (dashboard.trips ?? []).map((trip) => ({
        ...trip,
        publishedAt: trip.publishedAt ?? null,
        startedAt: trip.startedAt ?? null,
        closedAt: trip.closedAt ?? null,
      })),
      asOf: dashboard.asOf,
    };
  }

  // Declared after `deliveries/assigned` so that literal path keeps matching first.
  @RequirePermissions(PERMISSIONS.DELIVERY_ACCEPT)
  @Get('fulfillment/deliveries/:deliveryId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOwnDelivery()
  async getOwn(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('deliveryId', ParseUUIDPipe) deliveryId: string,
  ) {
    const detail = await this.client.getOwnDelivery({
      actor: toVerifiedActor(user),
      deliveryId,
    });
    return {
      delivery: detail.delivery,
      custody: detail.custody ?? null,
      handoverSession: detail.handoverSession ?? null,
      handover: detail.handover ?? null,
      failure: detail.failure ?? null,
      appliedRequests: detail.appliedRequests ?? [],
    };
  }
}
