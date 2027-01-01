import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequireAnyPermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { TripPlanningGrpcClient } from '../../clients/trip-planning-grpc.client';
import {
  ApiGetDeliveryTripDocs,
  ApiListDeliveryTripsDocs,
} from '../docs/delivery-trips.swagger';
import {
  DeliveryTripParamDto,
  ListDeliveryTripsQueryDto,
} from '../dto/delivery-trips.request.dto';
import type {
  DeliveryTripDetailDto,
  ListedDeliveryDayDto,
} from '../dto/delivery-trips.response.dto';
import {
  toDeliveryTripDetailDto,
  toListedDeliveryDayDto,
} from '../mappers/delivery-trips-http.mapper';

/** The store staff read them too: which parcel goes with which shipper, and which one comes back. */
@ApiTags('fulfillment-delivery-trips')
@Controller('admin/fulfillment/delivery-trips')
@RequireAnyPermissions(PERMISSIONS.DELIVERY_MANAGE, PERMISSIONS.STORE_HANDOVER)
export class DeliveryTripViewsController {
  constructor(private readonly trips: TripPlanningGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListDeliveryTripsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() { date, shift, status }: ListDeliveryTripsQueryDto,
  ): Promise<ListedDeliveryDayDto> {
    return toListedDeliveryDayDto(
      await this.trips.list({
        actor: toVerifiedActor(user),
        date,
        shift,
        status,
      }),
    );
  }

  @Get(':tripId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetDeliveryTripDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { tripId }: DeliveryTripParamDto,
  ): Promise<DeliveryTripDetailDto> {
    return toDeliveryTripDetailDto(
      await this.trips.get({ actor: toVerifiedActor(user), tripId }),
    );
  }
}
