import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminPickupFollowUpService } from '../services/admin-pickup-follow-up.service';
import { RequirePermissions, Roles } from '@app/auth';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { DecideCancellationDto } from '../dto/order-cancellation.dto';
import { ApiOrderCancellation } from '../docs/order-cancellation.swagger';
import { PERMISSIONS } from '@app/contracts';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import {
  CreateFinalQuoteBodyDto,
  ListAdminOrdersQueryDto,
  UpdateFinalQuoteBodyDto,
  UpdateOrderStatusBodyDto,
} from '../dto';
import {
  ApiCreateFinalQuoteDocs,
  ApiGetAdminOrderDetailsDocs,
  ApiListAdminOrdersDocs,
  ApiPublishFinalQuoteDocs,
  ApiUpdateFinalQuoteDocs,
  ApiUpdateOrderStatusDocs,
} from '../docs/order-management.swagger';
import {
  toCreateFinalQuoteGrpcRequest,
  toGetAdminOrderDetailsGrpcRequest,
  toListAdminOrdersGrpcRequest,
  toPublishFinalQuoteGrpcRequest,
  toUpdateFinalQuoteGrpcRequest,
  toUpdateOrderStatusGrpcRequest,
} from '../mappers/order-management-http.mapper';

@ApiTags('commerce-admin-orders')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly orderingClient: OrderingGrpcClient,
    private readonly pickup: AdminPickupFollowUpService,
  ) {}

  // ---------------------------------------------------------------------------
  // [ORDER-006] GET /api/v1/admin/orders
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiListAdminOrdersDocs()
  async listAdminOrders(@Query() query: ListAdminOrdersQueryDto) {
    const res = await this.orderingClient.listAdminOrders(
      toListAdminOrdersGrpcRequest(query),
    );
    const page = res.page ?? query.page ?? 1;
    const limit = res.limit ?? query.limit ?? 20;
    const total = res.total ?? 0;
    const totalPages = total <= 0 ? 0 : Math.ceil(total / limit);

    const orders = res.items ?? [];
    const followUps = await this.pickup.forOrders(orders);
    return toPaginatedSuccessResponse({
      data: orders.map((order) => ({
        ...order,
        pickupFollowUp: followUps.get(order.id),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // [ORDER-ADMIN-01] GET /api/v1/admin/orders/:orderId
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @Get(':orderId')
  @HttpCode(HttpStatus.OK)
  @ApiGetAdminOrderDetailsDocs()
  async getAdminOrderDetails(@Param('orderId', ParseUUIDPipe) orderId: string) {
    const order = await this.orderingClient.getAdminOrderDetails(
      toGetAdminOrderDetailsGrpcRequest(orderId),
    );
    const followUps = await this.pickup.forOrders([order]);
    return { ...order, pickupFollowUp: followUps.get(order.id) };
  }

  // ---------------------------------------------------------------------------
  // [ORDER-ADMIN-02] PATCH /api/v1/admin/orders/:orderId/status
  // ---------------------------------------------------------------------------
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/cancel-requests/:requestId/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOrderCancellation(
    'Approve or reject cancellation after the Production Lock',
  )
  decideCancellation(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: DecideCancellationDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.decideOrderCancellation({
      actor: toVerifiedActor(user),
      orderId,
      requestId,
      ...body,
    });
  }

  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Patch(':orderId/status')
  @HttpCode(HttpStatus.OK)
  @ApiUpdateOrderStatusDocs()
  async updateOrderStatus(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: UpdateOrderStatusBodyDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.updateOrderStatus(
      toUpdateOrderStatusGrpcRequest(orderId, body, user?.userId),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-011] POST /api/v1/admin/orders/:orderId/quotes
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/quotes')
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateFinalQuoteDocs()
  async createFinalQuote(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CreateFinalQuoteBodyDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.createFinalQuote(
      toCreateFinalQuoteGrpcRequest(orderId, body, user?.userId),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-012] PATCH /api/v1/admin/orders/:orderId/quotes/:quoteId
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Patch(':orderId/quotes/:quoteId')
  @HttpCode(HttpStatus.OK)
  @ApiUpdateFinalQuoteDocs()
  async updateFinalQuote(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
    @Body() body: UpdateFinalQuoteBodyDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.updateFinalQuote(
      toUpdateFinalQuoteGrpcRequest(orderId, quoteId, body, user?.userId),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-013 Part A] POST /api/v1/admin/orders/:orderId/quotes/:quoteId/publish
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/quotes/:quoteId/publish')
  @HttpCode(HttpStatus.OK)
  @ApiPublishFinalQuoteDocs()
  async publishFinalQuote(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.publishFinalQuote(
      toPublishFinalQuoteGrpcRequest(orderId, quoteId, user?.userId),
    );
  }
}
