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
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { StaffDeliveriesGrpcClient } from '../../clients/staff-deliveries-grpc.client';
import {
  ApiCancelDeliveryDocs,
  ApiListDeliveriesDocs,
  ApiRenewDeliveryCodeDocs,
  ApiReturnDeliveryDocs,
} from '../docs/deliveries.swagger';
import {
  CancelDeliveryBodyDto,
  DeliveryParamDto,
  ListDeliveriesQueryDto,
  ReturnDeliveryBodyDto,
} from '../dto/deliveries.request.dto';
import type { StaffDeliveryDto } from '../dto/deliveries.response.dto';
import { toStaffDeliveryDto } from '../mappers/deliveries-http.mapper';

@ApiTags('fulfillment-deliveries')
@Controller('admin/fulfillment/deliveries')
@RequirePermissions(PERMISSIONS.DELIVERY_MANAGE)
export class DeliveriesController {
  constructor(private readonly deliveries: StaffDeliveriesGrpcClient) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListDeliveriesDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListDeliveriesQueryDto,
  ): Promise<SuccessResponse<StaffDeliveryDto[]>> {
    const { data = [], pagination } = await this.deliveries.list({
      actor: toVerifiedActor(user),
      pagination: toGrpcPagination(query),
      status: query.status,
      from: query.from,
      to: query.to,
      search: query.search,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toStaffDeliveryDto),
      pagination,
    });
  }

  @Post(':deliveryId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiCancelDeliveryDocs()
  async cancel(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { deliveryId }: DeliveryParamDto,
    @Body() { reason }: CancelDeliveryBodyDto,
  ): Promise<StaffDeliveryDto> {
    return toStaffDeliveryDto(
      await this.deliveries.cancel({
        actor: toVerifiedActor(user),
        deliveryId,
        reason,
      }),
    );
  }

  @Post(':deliveryId/new-code')
  @HttpCode(HttpStatus.OK)
  @ApiRenewDeliveryCodeDocs()
  async renewCode(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { deliveryId }: DeliveryParamDto,
  ): Promise<StaffDeliveryDto> {
    return toStaffDeliveryDto(
      await this.deliveries.renewCode({
        actor: toVerifiedActor(user),
        deliveryId,
      }),
    );
  }

  @Post(':deliveryId/return')
  @HttpCode(HttpStatus.OK)
  @ApiReturnDeliveryDocs()
  async takeBack(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { deliveryId }: DeliveryParamDto,
    @Body() { condition, faultParty, note }: ReturnDeliveryBodyDto,
  ): Promise<StaffDeliveryDto> {
    return toStaffDeliveryDto(
      await this.deliveries.takeBack({
        actor: toVerifiedActor(user),
        deliveryId,
        condition,
        faultParty: faultParty ?? undefined,
        note: note ?? undefined,
      }),
    );
  }
}
