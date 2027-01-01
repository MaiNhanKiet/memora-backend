import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { ShipperSchedulesGrpcClient } from '../../clients/shipper-schedules-grpc.client';
import {
  ApiListShipperSchedulesDocs,
  ApiRemoveSpecialDayDocs,
  ApiSetSpecialDayDocs,
  ApiSetWeeklyScheduleDocs,
} from '../docs/shipper-schedules.swagger';
import {
  ListShipperSchedulesQueryDto,
  SetSpecialDayBodyDto,
  SetWeeklyScheduleBodyDto,
  ShipperDayParamDto,
  ShipperParamDto,
} from '../dto/shipper-schedules.request.dto';
import type { ShipperScheduleDto } from '../dto/shipper-schedules.response.dto';
import { toShipperScheduleDto } from '../mappers/shipper-schedules-http.mapper';

@ApiTags('fulfillment-shipper-schedules')
@Controller('admin/fulfillment')
@RequirePermissions(PERMISSIONS.DELIVERY_MANAGE)
export class ShipperSchedulesController {
  constructor(private readonly schedules: ShipperSchedulesGrpcClient) {}

  @Get('shipper-schedules')
  @Header('Cache-Control', 'private, no-store')
  @ApiListShipperSchedulesDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() { from, days }: ListShipperSchedulesQueryDto,
  ): Promise<ShipperScheduleDto[]> {
    const { items = [] } = await this.schedules.list({
      actor: toVerifiedActor(user),
      from,
      days,
    });
    return items.map(toShipperScheduleDto);
  }

  @Put('shippers/:shipperUserId/weekly-schedule')
  @ApiSetWeeklyScheduleDocs()
  async setWeekly(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { shipperUserId }: ShipperParamDto,
    @Body() { effectiveFrom, days }: SetWeeklyScheduleBodyDto,
  ): Promise<ShipperScheduleDto> {
    return toShipperScheduleDto(
      await this.schedules.setWeekly({
        actor: toVerifiedActor(user),
        shipperUserId,
        effectiveFrom,
        days: days.map(({ weekday, shift }) => ({ weekday, shift })),
      }),
    );
  }

  @Put('shippers/:shipperUserId/special-days/:date')
  @ApiSetSpecialDayDocs()
  async setSpecialDay(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { shipperUserId, date }: ShipperDayParamDto,
    @Body() { shift, reason }: SetSpecialDayBodyDto,
  ): Promise<ShipperScheduleDto> {
    return toShipperScheduleDto(
      await this.schedules.setSpecialDay({
        actor: toVerifiedActor(user),
        shipperUserId,
        date,
        shift,
        reason,
      }),
    );
  }

  @Delete('shippers/:shipperUserId/special-days/:date')
  @ApiRemoveSpecialDayDocs()
  async removeSpecialDay(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { shipperUserId, date }: ShipperDayParamDto,
  ): Promise<ShipperScheduleDto> {
    return toShipperScheduleDto(
      await this.schedules.removeSpecialDay({
        actor: toVerifiedActor(user),
        shipperUserId,
        date,
      }),
    );
  }
}
