import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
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
import { DeliveryGrpcClient } from '../../clients/delivery-grpc.client';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import {
  ApiListDeliveryTrips,
  ApiPreviewIncidentResolution,
  ApiSetDraftDeliveryTrip,
  ApiSetDeliveryTripManifest,
} from '../docs/delivery-trip.swagger';
import {
  ListDeliveryTripsQueryDto,
  DeliveryManifestActionDto,
  SetDraftDeliveryTripDto,
} from '../dto/delivery-trip.dto';

@ApiTags('fulfillment-delivery')
@Controller('admin/fulfillment/delivery-trips')
export class DeliveryTripController {
  constructor(
    private readonly client: DeliveryGrpcClient,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  @Get()
  // Read-only: DELIVERY_DISPATCH sees the same trip list as DELIVERY_ASSIGN.
  @RequireAnyPermissions(
    PERMISSIONS.DELIVERY_ASSIGN,
    PERMISSIONS.DELIVERY_DISPATCH,
  )
  @ApiListDeliveryTrips()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListDeliveryTripsQueryDto,
  ) {
    // Delivered routes on the map: trip planners only (DELIVERY_ASSIGN, Kiệt 2026-12-11).
    const closedMap =
      query.map === true &&
      (await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.DELIVERY_ASSIGN,
      ]));
    const { trips = [], store } = await this.client.listTrips({
      actor: toVerifiedActor(user),
      from: query.from,
      to: query.to,
      ...(query.map ? { includeMap: true } : {}),
      ...(closedMap ? { includeClosedMap: true } : {}),
    });
    return { trips, ...(store ? { store } : {}) };
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.DELIVERY_ASSIGN)
  @ApiSetDraftDeliveryTrip()
  setDraft(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: SetDraftDeliveryTripDto,
  ) {
    return this.client.setDraftTrip({ ...body, actor: toVerifiedActor(user) });
  }

  @Get(':tripId/incidents/:incidentId/resolution-preview')
  @RequireAnyPermissions(
    PERMISSIONS.DELIVERY_ASSIGN,
    PERMISSIONS.DELIVERY_DISPATCH,
    PERMISSIONS.DELIVERY_REASSIGN,
  )
  @ApiPreviewIncidentResolution()
  previewIncidentResolution(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
  ) {
    return this.client.previewIncidentResolution({
      actor: toVerifiedActor(user),
      tripId,
      incidentId,
    });
  }

  @Post(':tripId/actions')
  @HttpCode(HttpStatus.OK)
  @RequireAnyPermissions(
    PERMISSIONS.DELIVERY_ASSIGN,
    PERMISSIONS.DELIVERY_DISPATCH,
    PERMISSIONS.DELIVERY_REASSIGN,
  )
  @ApiSetDeliveryTripManifest()
  async act(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: DeliveryManifestActionDto,
  ) {
    const actionPermissions = {
      CLOSE: PERMISSIONS.DELIVERY_DISPATCH,
      CANCEL: PERMISSIONS.DELIVERY_REASSIGN,
      REASSIGN_SHIPPER: PERMISSIONS.DELIVERY_REASSIGN,
      PUBLISH: PERMISSIONS.DELIVERY_ASSIGN,
      SET_MANIFEST: PERMISSIONS.DELIVERY_ASSIGN,
      SEND_DELIVERY_WINDOW: PERMISSIONS.DELIVERY_ASSIGN,
      RESOLVE_INCIDENT: PERMISSIONS.DELIVERY_REASSIGN,
      REQUEUE_DELIVERY: PERMISSIONS.DELIVERY_REASSIGN,
      REFRESH_ETA: PERMISSIONS.DELIVERY_REASSIGN,
    };
    const permission = actionPermissions[body.action];
    if (!(await this.permissions.hasAllPermissions(user, [permission])))
      throw new ForbiddenException('Permission does not match the trip action');
    const command = {
      actor: toVerifiedActor(user),
      tripId,
      requestId: body.requestId,
      expectedRevision: body.expectedRevision,
    };
    if (body.action === 'PUBLISH') {
      if (body.stops !== undefined)
        throw new BadRequestException('Publish uses the current manifest');
      return this.client.publishTrip(command);
    }
    if (body.action === 'CLOSE') {
      if (body.stops !== undefined)
        throw new BadRequestException('Close uses the current manifest');
      return this.client.closeTrip(command);
    }
    if (body.action === 'REASSIGN_SHIPPER') {
      if (
        !body.shipperId ||
        body.stops !== undefined ||
        body.automatic !== undefined
      )
        throw new BadRequestException(
          'REASSIGN_SHIPPER needs shipperId and keeps the current manifest',
        );
      return this.client.reassignTripShipper({
        ...command,
        shipperId: body.shipperId,
        reason: body.reason,
      });
    }
    if (body.shipperId !== undefined)
      throw new BadRequestException('shipperId is only for REASSIGN_SHIPPER');
    if (body.action === 'CANCEL') {
      if (body.stops !== undefined)
        throw new BadRequestException('Cancel uses the current manifest');
      return this.client.cancelTrip({ ...command, reason: body.reason });
    }
    if (body.action !== 'SET_MANIFEST') {
      if (body.stops || body.automatic !== undefined)
        throw new BadRequestException('Use the current trip manifest');
      return this.client.actOnManagedTrip({
        ...command,
        action: body.action,
        reason: body.reason,
        incidentId: body.incidentId,
        deliveryId: body.deliveryId,
        chooseNewDate: body.chooseNewDate,
        expectedScopeToken: body.expectedScopeToken,
      });
    }
    return this.client.setTripManifest({
      ...command,
      stops: body.stops,
      automatic: body.automatic,
    });
  }
}
