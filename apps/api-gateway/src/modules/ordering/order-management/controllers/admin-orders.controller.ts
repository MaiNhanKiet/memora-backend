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
import { ApiConflictResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RetryProductionLockResponseDto } from '../dto/admin-order-payment-attention.response.dto';
import { AdminPickupFollowUpService } from '../services/admin-pickup-follow-up.service';
import { RequirePermissions, Roles } from '@app/auth';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { DecideCancellationDto } from '../dto/order-cancellation.dto';
import {
  ApiOrderCancellation,
  ApiOrderCancellationDetail,
  ApiRecordStoreCashPayment,
  ApiResumeOrderCancellation,
} from '../docs/order-cancellation.swagger';
import { PERMISSIONS } from '@app/contracts';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { PickupHandoverGrpcClient } from '../../../fulfillment/clients/pickup-handover-grpc.client';
import {
  DeliveryFollowUpDto,
  RecordDeliveryFollowUpDto,
} from '../dto/delivery-follow-up.dto';
import {
  DecideUnclaimedCaseDto,
  ListUnclaimedCasesQueryDto,
} from '../dto/unclaimed-case.dto';
import {
  ApiDecideUnclaimedCase,
  ApiListUnclaimedCases,
} from '../docs/unclaimed-case.swagger';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import {
  CreateFinalQuoteBodyDto,
  FinalQuotePreviewResponseDto,
  ListAdminOrdersQueryDto,
  PublishFinalQuoteBodyDto,
  RecordStoreCashPaymentDto,
  UpdateFinalQuoteBodyDto,
} from '../dto';
import {
  ApiCreateFinalQuoteDocs,
  ApiGetAdminOrderDetailsDocs,
  ApiListAdminOrdersDocs,
  ApiOrderActionCountsDocs,
  ApiOrderStageCountsDocs,
  ApiAdminQuoteDetailDocs,
  ApiOrderEventsDocs,
  ApiPreviewFinalQuoteDocs,
  ApiPublishFinalQuoteDocs,
  ApiUpdateFinalQuoteDocs,
} from '../docs/order-management.swagger';
import {
  toCreateFinalQuoteGrpcRequest,
  toGetAdminOrderDetailsGrpcRequest,
  toListAdminOrdersGrpcRequest,
  toPreviewFinalQuoteGrpcRequest,
  toPublishFinalQuoteGrpcRequest,
  toUpdateFinalQuoteGrpcRequest,
} from '../mappers/order-management-http.mapper';

@ApiTags('commerce-admin-orders')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly orderingClient: OrderingGrpcClient,
    private readonly pickup: AdminPickupFollowUpService,
    private readonly handover: PickupHandoverGrpcClient,
  ) {}

  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Get('unclaimed-cases')
  @HttpCode(HttpStatus.OK)
  @ApiListUnclaimedCases()
  async listUnclaimedCases(
    @Query() query: ListUnclaimedCasesQueryDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const result = await this.handover.listUnclaimedCases({
      actor: toVerifiedActor(user),
      state: query.state,
      page,
      limit,
    });
    const total = result.total ?? 0;
    return toPaginatedSuccessResponse({
      data: result.items ?? [],
      pagination: {
        page: result.page ?? page,
        limit: result.limit ?? limit,
        total,
        totalPages: total <= 0 ? 0 : Math.ceil(total / (result.limit ?? limit)),
      },
    });
  }

  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/unclaimed-case/decision')
  @HttpCode(HttpStatus.OK)
  @ApiDecideUnclaimedCase()
  decideUnclaimedCase(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: DecideUnclaimedCaseDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.handover.decideUnclaimedCase({
      ...body,
      orderId,
      actor: toVerifiedActor(user),
    });
  }

  // ---------------------------------------------------------------------------
  // [ORDER-006] GET /api/v1/admin/orders
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiListAdminOrdersDocs()
  async listAdminOrders(
    @Query() query: ListAdminOrdersQueryDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const actor = toVerifiedActor(user);
    const request = toListAdminOrdersGrpcRequest(query);
    // order-list-actions: needsAction=CALL_DELIVERY_DATE is the same queue as deliveryContactRequired.
    const pending =
      query.deliveryContactRequired === 'true' ||
      query.needsAction === 'CALL_DELIVERY_DATE'
        ? await this.pickup.pendingDeliveries(actor)
        : undefined;
    if (pending && !pending.length)
      return toPaginatedSuccessResponse({
        data: [],
        pagination: {
          page: query.page ?? 1,
          limit: query.limit ?? 20,
          total: 0,
          totalPages: 0,
        },
      });
    request.orderIds = pending?.map(({ orderId }) => orderId);
    const res = await this.orderingClient.listAdminOrders(request);
    const page = res.page ?? query.page ?? 1;
    const limit = res.limit ?? query.limit ?? 20;
    const total = res.total ?? 0;
    const totalPages = total <= 0 ? 0 : Math.ceil(total / limit);

    const orders = res.items ?? [];
    const [followUps, deliveryFollowUps] = await Promise.all([
      this.pickup.forOrders(orders),
      pending
        ? new Map(pending.map((item) => [item.orderId, item]))
        : this.pickup.forDeliveryOrders(orders, actor),
    ]);
    return toPaginatedSuccessResponse({
      data: orders.map((order) => {
        const deliveryFollowUp = deliveryFollowUps.get(order.id);
        return {
          ...order,
          pickupFollowUp: followUps.get(order.id),
          deliveryFollowUp,
          // A pending delivery date call outranks the waiting states only.
          ...(deliveryFollowUp &&
            (order.nextAction ?? 'NONE').startsWith('NONE') && {
              nextAction: 'CALL_DELIVERY_DATE',
            }),
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  }

  // order-list-actions: GET /api/v1/admin/orders/action-counts (declared before :orderId).
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @Get('action-counts')
  @HttpCode(HttpStatus.OK)
  @ApiOrderActionCountsDocs()
  async getActionCounts(@CurrentUser() user: AuthenticatedPrincipal) {
    const actor = toVerifiedActor(user);
    const [commerce, pending] = await Promise.all([
      this.orderingClient.getAdminOrderActionCounts(),
      this.pickup.pendingDeliveries(actor),
    ]);
    // Same filter as needsAction=CALL_DELIVERY_DATE: pending follow-ups of READY_FOR_HANDOVER
    // delivery orders.
    const callDeliveryDate = pending.length
      ? ((
          await this.orderingClient.listAdminOrders({
            orderIds: pending.map(({ orderId }) => orderId),
            limit: 1,
          })
        ).total ?? 0)
      : 0;
    const counts: Record<string, number> = {};
    for (const { code, count } of commerce.counts ?? []) counts[code] = count;
    counts.CALL_DELIVERY_DATE = callDeliveryDate;
    return counts;
  }

  // order-stage-filter: GET /api/v1/admin/orders/stage-counts (declared before :orderId).
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @Get('stage-counts')
  @HttpCode(HttpStatus.OK)
  @ApiOrderStageCountsDocs()
  async getStageCounts() {
    const { stageCounts } =
      await this.orderingClient.getAdminOrderActionCounts();
    const counts: Record<string, number> = {};
    for (const { code, count } of stageCounts ?? []) counts[code] = count;
    return counts;
  }

  // order-list-actions: GET /api/v1/admin/orders/:orderId/events
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @Get(':orderId/events')
  @HttpCode(HttpStatus.OK)
  @ApiOrderEventsDocs()
  async listOrderEvents(@Param('orderId', ParseUUIDPipe) orderId: string) {
    const [commerce, operations] = await Promise.all([
      this.orderingClient.listAdminOrderEvents(orderId),
      this.handover
        .listOrderOperationsEvents(orderId)
        .then((res) => ({ events: res.events ?? [], available: true }))
        .catch(() => ({ events: [], available: false })),
    ]);
    const events = [...(commerce.events ?? []), ...operations.events].sort(
      (a, b) => a.at.localeCompare(b.at),
    );
    return { events, operationsEventsAvailable: operations.available };
  }

  // ---------------------------------------------------------------------------
  // [ORDER-ADMIN-01] GET /api/v1/admin/orders/:orderId
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @Get(':orderId')
  @HttpCode(HttpStatus.OK)
  @ApiGetAdminOrderDetailsDocs()
  async getAdminOrderDetails(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const order = await this.orderingClient.getAdminOrderDetails(
      toGetAdminOrderDetailsGrpcRequest(orderId),
    );
    const [pickup, delivery] = await Promise.all([
      this.pickup.forOrders([order]),
      this.pickup.forDeliveryOrders([order], toVerifiedActor(user)),
    ]);
    return {
      ...order,
      fulfillmentModeChange: order.fulfillmentModeChange ?? null,
      items: order.items.map((item) => ({
        ...item,
        currentVersion: item.currentVersion ?? null,
        finalQuoteBlocker: item.finalQuoteBlocker ?? null,
      })),
      pickupFollowUp: pickup.get(order.id),
      deliveryFollowUp: delivery.get(order.id),
    };
  }

  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/delivery-follow-ups')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record a call about choosing a home delivery date',
  })
  @ApiSuccessResponse({ type: DeliveryFollowUpDto, status: 200 })
  @ApiConflictResponse({
    description:
      'The order no longer needs a delivery date call or the request changed',
  })
  recordDeliveryFollowUp(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() body: RecordDeliveryFollowUpDto,
  ) {
    return this.handover.recordDeliveryFollowUp({
      ...body,
      orderId,
      actor: toVerifiedActor(user),
    });
  }

  // ---------------------------------------------------------------------------
  // [ORDER-ADMIN-02] PATCH /api/v1/admin/orders/:orderId/status
  // ---------------------------------------------------------------------------
  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/cancel-requests/:requestId/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOrderCancellation(
    'Approve or reject a cancellation request (after the Production Lock, or FP/SW before it)',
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

  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/cancel-requests/:requestId/resume')
  @HttpCode(HttpStatus.OK)
  @ApiResumeOrderCancellation()
  resumeCancellation(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.resumeOrderCancellation({
      actor: toVerifiedActor(user),
      orderId,
      requestId,
    });
  }

  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/production-lock/retry')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retry creating the Production Lock now',
    description:
      'Re-runs the Production Lock authorization for a paid or confirmed order (for example after STOCK_UNAVAILABLE or PRODUCTION_LOCK_RETRY_EXHAUSTED). Idempotent when the order is already locked.',
  })
  @ApiSuccessResponse({ type: RetryProductionLockResponseDto, status: 200 })
  @ApiConflictResponse({
    description:
      'PRODUCTION_LOCK_NOT_APPLICABLE (order is not waiting for a lock) or PRODUCTION_LOCK_RETRY_IN_PROGRESS',
  })
  retryProductionLock(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.retryProductionLock({
      actor: toVerifiedActor(user),
      orderId,
    });
  }

  @Roles('MANAGER')
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Get(':orderId/cancel-requests/:requestId')
  @ApiOrderCancellationDetail()
  async getCancellation(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const { summary, ...progress } =
      await this.orderingClient.getOrderCancellation({
        actor: toVerifiedActor(user),
        orderId,
        requestId,
      });
    return { ...summary, ...progress };
  }

  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Post(':orderId/payments/cash')
  @HttpCode(HttpStatus.CREATED)
  @ApiRecordStoreCashPayment()
  recordStoreCashPayment(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: RecordStoreCashPaymentDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.recordStoreCashPayment({
      actor: toVerifiedActor(user),
      orderId,
      requestId: body.requestId,
      amount: body.amount,
      note: body.note,
    });
  }

  // ---------------------------------------------------------------------------
  // GET /api/v1/admin/orders/:orderId/quotes/preview (read-only, same permission as ORDER-011)
  // ---------------------------------------------------------------------------
  @RequirePermissions(PERMISSIONS.ORDER_MANAGE_OPERATIONS)
  @Get(':orderId/quotes/preview')
  @HttpCode(HttpStatus.OK)
  @ApiPreviewFinalQuoteDocs()
  async previewFinalQuote(
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<FinalQuotePreviewResponseDto> {
    return this.orderingClient.previewFinalQuote(
      toPreviewFinalQuoteGrpcRequest(orderId),
    );
  }

  // admin-quote-detail: GET /api/v1/admin/orders/:orderId/quotes/:quoteId (declared after
  // quotes/preview). Staff read of one quote of any order, with its lines.
  @RequirePermissions(PERMISSIONS.ORDER_READ_OPERATIONS)
  @Get(':orderId/quotes/:quoteId')
  @HttpCode(HttpStatus.OK)
  @ApiAdminQuoteDetailDocs()
  async getAdminOrderQuote(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
  ) {
    // No actor: Commerce skips the owner check and still requires the quote to belong to the
    // order (404 otherwise). The customer who rejected a quote is not shown.
    const { rejectedByCustomerIdentityId: _rejectedBy, ...quote } =
      await this.orderingClient.getOrderQuoteById({ orderId, quoteId });
    return quote;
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
    @Body() body: PublishFinalQuoteBodyDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.publishFinalQuote(
      toPublishFinalQuoteGrpcRequest(orderId, quoteId, user?.userId, body),
    );
  }
}
