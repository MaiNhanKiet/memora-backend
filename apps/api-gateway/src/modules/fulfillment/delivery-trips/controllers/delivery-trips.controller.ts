import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { TripPlanningGrpcClient } from '../../clients/trip-planning-grpc.client';
import {
  ApiCancelDeliveryTripDocs,
  ApiCloseDeliveryTripDocs,
  ApiPlanDeliveryTripsDocs,
  ApiPublishDeliveryTripDocs,
  ApiReassignDeliveryTripDocs,
  ApiSetTripStopsDocs,
} from '../docs/delivery-trips.swagger';
import {
  CancelDeliveryTripBodyDto,
  DeliveryTripParamDto,
  PlanDeliveryTripsBodyDto,
  ReassignDeliveryTripBodyDto,
  SetTripStopsBodyDto,
} from '../dto/delivery-trips.request.dto';
import type {
  DeliveryTripDetailDto,
  PlannedDeliveryDayDto,
} from '../dto/delivery-trips.response.dto';
import {
  toDeliveryTripDetailDto,
  toPlannedDeliveryDayDto,
} from '../mappers/delivery-trips-http.mapper';

@ApiTags('fulfillment-delivery-trips')
@Controller('admin/fulfillment/delivery-trips')
@RequirePermissions(PERMISSIONS.DELIVERY_MANAGE)
export class DeliveryTripsController {
  constructor(private readonly trips: TripPlanningGrpcClient) {}

  @Post('plan')
  @HttpCode(HttpStatus.OK)
  @ApiPlanDeliveryTripsDocs()
  async plan(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() { date }: PlanDeliveryTripsBodyDto,
  ): Promise<PlannedDeliveryDayDto> {
    return toPlannedDeliveryDayDto(
      await this.trips.plan({ actor: toVerifiedActor(user), date }),
    );
  }

  @Put(':tripId/stops')
  @ApiSetTripStopsDocs()
  async setStops(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { tripId }: DeliveryTripParamDto,
    @Body() { deliveryIds }: SetTripStopsBodyDto,
  ): Promise<DeliveryTripDetailDto> {
    return toDeliveryTripDetailDto(
      await this.trips.setStops({
        actor: toVerifiedActor(user),
        tripId,
        deliveryIds,
      }),
    );
  }

  @Post(':tripId/publish')
  @HttpCode(HttpStatus.OK)
  @ApiPublishDeliveryTripDocs()
  async publish(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { tripId }: DeliveryTripParamDto,
  ): Promise<DeliveryTripDetailDto> {
    return toDeliveryTripDetailDto(
      await this.trips.publish({ actor: toVerifiedActor(user), tripId }),
    );
  }

  @Patch(':tripId')
  @ApiReassignDeliveryTripDocs()
  async reassign(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { tripId }: DeliveryTripParamDto,
    @Body() { shipperUserId, reason }: ReassignDeliveryTripBodyDto,
  ): Promise<DeliveryTripDetailDto> {
    return toDeliveryTripDetailDto(
      await this.trips.reassign({
        actor: toVerifiedActor(user),
        tripId,
        shipperUserId,
        reason,
      }),
    );
  }

  @Post(':tripId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiCancelDeliveryTripDocs()
  async cancel(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { tripId }: DeliveryTripParamDto,
    @Body() { reason }: CancelDeliveryTripBodyDto,
  ): Promise<DeliveryTripDetailDto> {
    return toDeliveryTripDetailDto(
      await this.trips.cancel({ actor: toVerifiedActor(user), tripId, reason }),
    );
  }

  @Post(':tripId/close')
  @HttpCode(HttpStatus.OK)
  @ApiCloseDeliveryTripDocs()
  async close(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { tripId }: DeliveryTripParamDto,
  ): Promise<DeliveryTripDetailDto> {
    return toDeliveryTripDetailDto(
      await this.trips.close({ actor: toVerifiedActor(user), tripId }),
    );
  }
}
