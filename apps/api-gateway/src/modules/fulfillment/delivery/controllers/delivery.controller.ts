import {
  Body,
  Controller,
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
  RequirePermissions,
  Roles,
  type AuthenticatedPrincipal,
} from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { DeliveryGrpcClient } from '../clients/delivery-grpc.client';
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

@ApiTags('fulfillment-delivery')
@Controller()
export class DeliveryController {
  constructor(private readonly client: DeliveryGrpcClient) {}

  @Post('admin/fulfillment/deliveries')
  @Roles('MANAGER')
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

  @Get('admin/fulfillment/deliveries')
  @Roles('MANAGER')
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
  @Roles('MANAGER')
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

  @Get('fulfillment/deliveries/assigned')
  @Header('Cache-Control', 'private, no-store')
  @Roles('DELIVERY_STAFF')
  @ApiListAssignedDeliveries()
  async listAssigned(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query() query: ListAssignedDeliveriesQueryDto,
  ) {
    const result = await this.client.listAssigned({
      actor: toVerifiedActor(user),
      status: query.status,
    });
    return { deliveries: result.deliveries ?? [] };
  }
}
