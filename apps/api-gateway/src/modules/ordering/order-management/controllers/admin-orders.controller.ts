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
import { RequirePermissions, type AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { RingEngravingParamsDto } from '../../../personalization/ring-engravings/dto/ring-engravings.request.dto';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import { ShortagesGrpcClient } from '../../clients/shortages-grpc.client';
import {
  ApiCancelAdminOrderDocs,
  ApiDropOrderEngravingDocs,
  ApiGetAdminOrderDocs,
  ApiListAdminOrdersDocs,
  ApiListOrderEventsDocs,
  ApiOrderActionCountsDocs,
  ApiOrderStageCountsDocs,
} from '../docs/admin-orders.swagger';
import { CancelAdminOrderBodyDto } from '../dto/admin-orders.body.dto';
import { ListAdminOrdersQueryDto } from '../dto/admin-orders.query.dto';
import { DropOrderEngravingBodyDto } from '../dto/engraving-drop.body.dto';
import type {
  AdminOrderDto,
  AdminOrderListItemDto,
  OrderActionCountsDto,
  OrderEventDto,
  OrderStageCountsDto,
} from '../dto/admin-orders.response.dto';
import {
  toAdminOrderDto,
  toAdminOrderListItemDto,
  toOrderActionCountsDto,
  toOrderEventDto,
  toOrderStageCountsDto,
} from '../mappers/admin-orders-http.mapper';

@ApiTags('commerce-admin-orders')
@Controller('admin/orders')
@RequirePermissions(PERMISSIONS.ORDER_READ)
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersGrpcClient,
    private readonly shortages: ShortagesGrpcClient,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListAdminOrdersDocs()
  async list(
    @Query() query: ListAdminOrdersQueryDto,
  ): Promise<SuccessResponse<AdminOrderListItemDto[]>> {
    const { data = [], pagination } = await this.orders.listStaffOrders({
      pagination: toGrpcPagination(query),
      status: query.status,
      search: query.search,
      waiting: query.waiting,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toAdminOrderListItemDto),
      pagination,
    });
  }

  // The two counts stand before `:orderId`, which would take their paths.
  @Get('stage-counts')
  @ApiOrderStageCountsDocs()
  async stageCounts(): Promise<OrderStageCountsDto> {
    return toOrderStageCountsDto(await this.orders.getOrderStageCounts());
  }

  @Get('action-counts')
  @ApiOrderActionCountsDocs()
  async actionCounts(): Promise<OrderActionCountsDto> {
    return toOrderActionCountsDto(await this.orders.getOrderActionCounts());
  }

  @Get(':orderId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetAdminOrderDocs()
  async get(
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<AdminOrderDto> {
    return toAdminOrderDto(await this.orders.getStaffOrder({ orderId }));
  }

  @Get(':orderId/events')
  @Header('Cache-Control', 'private, no-store')
  @ApiListOrderEventsDocs()
  async events(
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderEventDto[]> {
    const { items = [] } = await this.orders.listOrderEvents({ orderId });
    return items.map(toOrderEventDto);
  }

  @Post(':orderId/items/:ringItemId/engravings/:zoneCode/drop')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiDropOrderEngravingDocs()
  async dropEngraving(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param() { orderId, ringItemId, zoneCode }: RingEngravingParamsDto,
    @Body() { reason, customerAgreed }: DropOrderEngravingBodyDto,
  ): Promise<AdminOrderDto> {
    return toAdminOrderDto(
      await this.orders.dropOrderEngraving({
        actor: toVerifiedActor(user),
        orderId,
        ringItemId,
        zoneCode,
        reason,
        customerAgreed,
      }),
    );
  }

  @Post(':orderId/cancel')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE)
  @HttpCode(HttpStatus.OK)
  @ApiCancelAdminOrderDocs()
  async cancel(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CancelAdminOrderBodyDto,
  ): Promise<AdminOrderDto> {
    return toAdminOrderDto(
      await this.shortages.cancelOrderByStaff({
        actor: toVerifiedActor(user),
        orderId,
        reason: body.reason,
        refundAmountVnd: String(body.refundAmountVnd),
        customerAgreed: body.customerAgreed ?? false,
        issuedParts: body.issuedParts?.map(({ allocationId, action }) => ({
          allocationId,
          action,
        })),
      }),
    );
  }
}
