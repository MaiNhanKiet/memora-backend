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
  ApiListOwnDeliveryHistory,
} from '../docs/delivery.swagger';
import {
  AssignDeliveryDto,
  CreateDeliveryDto,
  ListAssignedDeliveriesQueryDto,
  ListDeliveriesQueryDto,
  ListOwnDeliveryHistoryQueryDto,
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
      deliveries: (dashboard.deliveries ?? []).map((delivery) => ({
        ...delivery,
        summary: {
          ...delivery.summary,
          orderNo: delivery.summary.orderNo ?? null,
        },
      })),
      trips: (dashboard.trips ?? []).map((trip) => ({
        ...trip,
        stops: (trip.stops ?? []).map((stop) => ({
          ...stop,
          location: stop.location ?? null,
          pickupEligibility: stop.pickupEligibility ?? null,
          orderNo: stop.orderNo ?? null,
        })),
        routeGeometry: trip.routeGeometry
          ? {
              ...trip.routeGeometry,
              complete: trip.routeGeometry.complete === true,
              missingStopCount: trip.routeGeometry.missingStopCount ?? 0,
            }
          : null,
        startTripEligibility: trip.startTripEligibility ?? null,
        plannedDepartureAt: trip.plannedDepartureAt ?? null,
        publishedAt: trip.publishedAt ?? null,
        startedAt: trip.startedAt ?? null,
        closedAt: trip.closedAt ?? null,
        overdue: trip.overdue === true,
      })),
      asOf: dashboard.asOf,
      store: dashboard.store ?? null,
    };
  }

  // Declared before `deliveries/:deliveryId` so that literal path keeps matching first.
  @RequirePermissions(PERMISSIONS.DELIVERY_ACCEPT)
  @Get('fulfillment/deliveries/history')
  @Header('Cache-Control', 'private, no-store')
  @ApiListOwnDeliveryHistory()
  async listOwnHistory(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListOwnDeliveryHistoryQueryDto,
  ) {
    const { from, to, page = 1, limit = 20 } = query;
    const result = await this.client.listOwnHistory({
      actor: toVerifiedActor(user),
      from,
      to,
      page,
      limit,
    });
    return toPaginatedSuccessResponse({
      data: (result.trips ?? []).map((trip) => ({
        tripId: trip.tripId,
        date: trip.date,
        status: trip.status,
        publishedAt: trip.publishedAt ?? null,
        startedAt: trip.startedAt ?? null,
        closedAt: trip.closedAt ?? null,
        cancelledAt: trip.cancelledAt ?? null,
        stops: (trip.stops ?? []).map((stop) => ({
          deliveryId: stop.deliveryId,
          orderId: stop.orderId,
          attemptNo: stop.attemptNo,
          sequence: stop.sequence,
          packageCode: stop.packageCode,
          removed: stop.removed === true,
          removedAt: stop.removedAt ?? null,
          status: stop.status ?? null,
          failureReason: stop.failureReason ?? null,
          returnReceipt: stop.returnReceipt ?? null,
          area: stop.area ?? {},
          orderNo: stop.orderNo ?? null,
          handedOverAt: stop.handedOverAt ?? null,
          handoverRecordId: stop.handoverRecordId ?? null,
          failedAt: stop.failedAt ?? null,
        })),
      })),
      pagination: { page, limit, total: result.total ?? 0 },
    });
  }

  // Declared after `deliveries/assigned` and `deliveries/history` so those literal paths keep
  // matching first.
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
    const session = detail.handoverSession;
    return {
      delivery: {
        ...detail.delivery,
        recipient: detail.delivery.recipient ?? null,
        address: detail.delivery.address ?? null,
        area: detail.delivery.area ?? {},
        piiHidden: detail.delivery.piiHidden === true,
        location: detail.delivery.location ?? null,
        pickupEligibility: detail.delivery.pickupEligibility ?? null,
        orderNo: detail.delivery.orderNo ?? null,
        verifyEligibility: detail.delivery.verifyEligibility ?? null,
        completeEligibility: detail.delivery.completeEligibility ?? null,
      },
      custody: detail.custody
        ? { ...detail.custody, events: detail.custody.events ?? [] }
        : null,
      handoverSession: session
        ? {
            ...session,
            verificationExpiresAt: session.verificationExpiresAt ?? null,
            canComplete: session.canComplete === true,
          }
        : null,
      handover: detail.handover ?? null,
      failure: detail.failure ?? null,
      appliedRequests: detail.appliedRequests ?? [],
      timeline: detail.timeline ?? [],
      previousAttempt: detail.previousAttempt ?? null,
      nextDeliveryId: detail.nextDeliveryId ?? null,
      appointment: detail.appointment ?? null,
      redeliveryFee: detail.redeliveryFee ?? null,
      returnReceipt: detail.returnReceipt ?? null,
      rings: detail.rings ?? [],
      fulfillmentModeChange: detail.fulfillmentModeChange ?? null,
      fulfillmentModeChangeStatus:
        detail.fulfillmentModeChangeStatus ?? 'UNKNOWN',
      store: detail.store ?? null,
    };
  }
}
