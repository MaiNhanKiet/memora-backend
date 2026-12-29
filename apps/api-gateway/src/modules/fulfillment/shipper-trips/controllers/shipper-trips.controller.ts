import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ShipperTripsGrpcClient } from '../../clients/shipper-trips-grpc.client';
import {
  ApiAnnounceArrivalDocs,
  ApiCompleteDeliveryDocs,
  ApiFailDeliveryDocs,
  ApiGetOwnTripDocs,
  ApiListOwnTripsDocs,
  ApiReportParcelIssueDocs,
  ApiStartTripDocs,
} from '../docs/shipper-trips.swagger';
import {
  AnnounceArrivalBodyDto,
  CompleteDeliveryBodyDto,
  FailDeliveryBodyDto,
  ListOwnTripsQueryDto,
  OwnDeliveryParamDto,
  OwnTripParamDto,
  ReportParcelIssueBodyDto,
  StartTripBodyDto,
} from '../dto/shipper-trips.request.dto';
import type {
  ShipperTripDetailDto,
  ShipperTripDto,
} from '../dto/shipper-trips.response.dto';
import {
  toShipperTripDetailDto,
  toShipperTripDto,
} from '../mappers/shipper-trips-http.mapper';

/** A Manager who also delivers sees here only the own trips. */
@ApiTags('fulfillment-shipper-trips')
@Controller('fulfillment')
@RequirePermissions(PERMISSIONS.DELIVERY_EXECUTE)
export class ShipperTripsController {
  constructor(private readonly trips: ShipperTripsGrpcClient) {}

  @Get('delivery-trips')
  @Header('Cache-Control', 'private, no-store')
  @ApiListOwnTripsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() { scope }: ListOwnTripsQueryDto,
  ): Promise<ShipperTripDto[]> {
    const { items = [] } = await this.trips.list({
      actor: toVerifiedActor(user),
      scope: scope === 'history' ? 'HISTORY' : 'NOW',
    });
    return items.map(toShipperTripDto);
  }

  @Get('delivery-trips/:tripId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOwnTripDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { tripId }: OwnTripParamDto,
  ): Promise<ShipperTripDetailDto> {
    return toShipperTripDetailDto(
      await this.trips.get({ actor: toVerifiedActor(user), tripId }),
    );
  }

  @Post('delivery-trips/:tripId/start')
  @HttpCode(HttpStatus.OK)
  @ApiStartTripDocs()
  async start(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { tripId }: OwnTripParamDto,
    @Body() { orderIds }: StartTripBodyDto,
  ): Promise<ShipperTripDetailDto> {
    return toShipperTripDetailDto(
      await this.trips.start({
        actor: toVerifiedActor(user),
        tripId,
        orderIds,
      }),
    );
  }

  @Post('deliveries/:deliveryId/parcel-issue')
  @HttpCode(HttpStatus.OK)
  @ApiReportParcelIssueDocs()
  async reportParcelIssue(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { deliveryId }: OwnDeliveryParamDto,
    @Body() { note }: ReportParcelIssueBodyDto,
  ): Promise<ShipperTripDetailDto> {
    return toShipperTripDetailDto(
      await this.trips.reportParcelIssue({
        actor: toVerifiedActor(user),
        deliveryId,
        note,
      }),
    );
  }

  @Post('deliveries/:deliveryId/arriving')
  @HttpCode(HttpStatus.OK)
  @ApiAnnounceArrivalDocs()
  async announceArrival(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { deliveryId }: OwnDeliveryParamDto,
    @Body() { minutes }: AnnounceArrivalBodyDto,
  ): Promise<ShipperTripDetailDto> {
    return toShipperTripDetailDto(
      await this.trips.announceArrival({
        actor: toVerifiedActor(user),
        deliveryId,
        minutes,
      }),
    );
  }

  @Post('deliveries/:deliveryId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiCompleteDeliveryDocs()
  async complete(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { deliveryId }: OwnDeliveryParamDto,
    @Body() { code }: CompleteDeliveryBodyDto,
  ): Promise<ShipperTripDetailDto> {
    return toShipperTripDetailDto(
      await this.trips.complete({
        actor: toVerifiedActor(user),
        deliveryId,
        code,
      }),
    );
  }

  @Post('deliveries/:deliveryId/failed')
  @HttpCode(HttpStatus.OK)
  @ApiFailDeliveryDocs()
  async fail(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { deliveryId }: OwnDeliveryParamDto,
    @Body() { result, reason, note, evidenceAssetId }: FailDeliveryBodyDto,
  ): Promise<ShipperTripDetailDto> {
    return toShipperTripDetailDto(
      await this.trips.fail({
        actor: toVerifiedActor(user),
        deliveryId,
        result,
        reason,
        note: note ?? undefined,
        evidenceAssetId: evidenceAssetId ?? undefined,
      }),
    );
  }
}
