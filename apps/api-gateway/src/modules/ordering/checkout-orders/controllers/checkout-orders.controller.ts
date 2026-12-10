import {
  Body,
  Controller,
  Delete,
  Get,
  ForbiddenException,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AllowGuest } from '@app/common';
import { PERMISSIONS } from '@app/contracts';
import { IamGrpcPermissionResolver } from '../../../iam/authorization/iam-grpc-permission.resolver';
import { CustomerCancellationRequestDto } from '../../order-management/dto/order-cancellation.dto';
import { ApiListMyRefundDestinations } from '../../payments/docs/refund-payouts.swagger';
import { ApiOrderCancellation } from '../../order-management/docs/order-cancellation.swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { RequiresGuestOrderSync } from '../../../../common/decorators/requires-guest-order-sync.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import { CheckoutOrderMemoryOrchestrator } from '../services/checkout-order-memory.orchestrator';
import {
  CancelOrderBodyDto,
  CreateOrderBodyDto,
  ListOrdersQueryDto,
  UpdateCurrentRingItemVersionBodyDto,
  OpenRingItemDesignDraftBodyDto,
  ConfirmRingItemDesignBodyDto,
  DiscardRingItemDesignDraftQueryDto,
} from '../dto';
import {
  ApiCancelOrderDocs,
  ApiCreateOrderDocs,
  ApiGetOrderByIdDocs,
  ApiGetOrderTimelineDocs,
  ApiGetRingItemDetailsDocs,
  ApiListOrdersDocs,
  ApiListRingItemVersionsDocs,
  ApiUpdateCurrentRingItemVersionDocs,
  ApiOpenRingItemDesignDraftDocs,
  ApiDiscardRingItemDesignDraftDocs,
  ApiConfirmRingItemDesignDocs,
} from '../docs/checkout-orders.swagger';
import {
  toCancelOrderGrpcRequest,
  toCreateOrderGrpcRequest,
  toGetOrderByIdGrpcRequest,
  toGetOrderTimelineGrpcRequest,
  toGetRingItemDetailsGrpcRequest,
  toListOrdersGrpcRequest,
  toListRingItemVersionsGrpcRequest,
  toListRingItemVersionsHttpResponse,
  toUpdateCurrentRingItemVersionHttpResponse,
  toUpdateCurrentRingItemVersionGrpcRequest,
  toOpenRingItemDesignDraftGrpcRequest,
  toDiscardRingItemDesignDraftGrpcRequest,
  toConfirmRingItemDesignGrpcRequest,
} from '../mappers/checkout-orders-http.mapper';

@ApiTags('commerce-orders')
@Controller('orders')
export class CheckoutOrdersController {
  constructor(
    private readonly orderingClient: OrderingGrpcClient,
    private readonly memoryOrchestrator: CheckoutOrderMemoryOrchestrator,
    private readonly permissions: IamGrpcPermissionResolver,
  ) {}

  // ---------------------------------------------------------------------------
  // [ORDER-001] POST /api/v1/orders
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Post()
  @RequiresGuestOrderSync()
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateOrderDocs()
  async createOrder(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() body: CreateOrderBodyDto,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    const order = await this.orderingClient.createOrder(
      toCreateOrderGrpcRequest(
        actor,
        body,
        principal === undefined && guest?.kind === 'VERIFIED_GUEST'
          ? guest.checkoutGuestSessionId
          : undefined,
      ),
    );
    await this.memoryOrchestrator.provisionCardsForCreatedOrder(
      actor,
      order.orderId,
      order.items,
      body.recipientEmail,
    );
    return order;
  }

  // ---------------------------------------------------------------------------
  // [ORDER-002] GET /api/v1/orders
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Get()
  @ApiListOrdersDocs()
  async listOrders(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Query() query: ListOrdersQueryDto,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    const res = await this.orderingClient.listOrders(
      toListOrdersGrpcRequest(actor, query),
    );
    const page = res.page ?? query.page ?? 1;
    const limit = res.limit ?? query.limit ?? 20;
    const total = res.total ?? 0;
    const totalPages = total <= 0 ? 0 : Math.ceil(total / limit);

    return toPaginatedSuccessResponse({
      data: res.items ?? [],
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // [ORDER-003] GET /api/v1/orders/:orderId
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Get(':orderId')
  @ApiGetOrderByIdDocs()
  async getOrderById(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    const { finalPaymentSatisfied: _finalPaymentSatisfied, ...order } =
      await this.orderingClient.getOrderById(
        toGetOrderByIdGrpcRequest(actor, orderId),
      );
    return {
      ...order,
      fulfillmentModeChange: order.fulfillmentModeChange ?? null,
    };
  }

  // ---------------------------------------------------------------------------
  // [ORDER-004] GET /api/v1/orders/:orderId/timeline
  // ---------------------------------------------------------------------------
  @Get(':orderId/timeline')
  @ApiGetOrderTimelineDocs()
  async getOrderTimeline(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    const actor = toVerifiedActor(principal);
    return this.orderingClient.getOrderTimeline(
      toGetOrderTimelineGrpcRequest(actor, orderId),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-007] GET /api/v1/orders/:orderId/items/:ringItemId
  // ---------------------------------------------------------------------------
  @Get(':orderId/items/:ringItemId')
  @ApiGetRingItemDetailsDocs()
  async getRingItemDetails(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
  ) {
    const actor = toVerifiedActor(principal);
    const details = await this.orderingClient.getRingItemDetails(
      toGetRingItemDetailsGrpcRequest(actor, orderId, ringItemId),
    );
    const memoryCard =
      await this.memoryOrchestrator.resolveMemoryCardForRingItem(
        actor,
        orderId,
        ringItemId,
        details.memoryEnabled && details.personalizationPackage !== 'NONE',
      );

    return {
      ...details,
      memoryCard,
    };
  }

  // ---------------------------------------------------------------------------
  // [ORDER-008] GET /api/v1/orders/:orderId/items/:ringItemId/versions
  // ---------------------------------------------------------------------------
  @Get(':orderId/items/:ringItemId/versions')
  @ApiListRingItemVersionsDocs()
  async listRingItemVersions(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
  ) {
    const actor = toVerifiedActor(principal);
    return toListRingItemVersionsHttpResponse(
      await this.orderingClient.listRingItemVersions(
        toListRingItemVersionsGrpcRequest(actor, orderId, ringItemId),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-009] PATCH /api/v1/orders/:orderId/items/:ringItemId/versions/current
  // ---------------------------------------------------------------------------
  @Patch(':orderId/items/:ringItemId/versions/current')
  @HttpCode(HttpStatus.OK)
  @ApiUpdateCurrentRingItemVersionDocs()
  async updateCurrentRingItemVersion(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() body: UpdateCurrentRingItemVersionBodyDto,
  ) {
    const actor = toVerifiedActor(principal);
    return toUpdateCurrentRingItemVersionHttpResponse(
      await this.orderingClient.updateCurrentRingItemVersion(
        toUpdateCurrentRingItemVersionGrpcRequest(
          actor,
          orderId,
          ringItemId,
          body,
        ),
      ),
    );
  }

  // [V1/V2 open] POST /api/v1/orders/:orderId/items/:ringItemId/versions/draft
  @Post(':orderId/items/:ringItemId/versions/draft')
  @HttpCode(HttpStatus.OK)
  @ApiOpenRingItemDesignDraftDocs()
  openRingItemDesignDraft(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() body: OpenRingItemDesignDraftBodyDto,
  ) {
    return this.orderingClient.openRingItemDesignDraft(
      toOpenRingItemDesignDraftGrpcRequest(
        toVerifiedActor(principal),
        orderId,
        ringItemId,
        body.expectedVersionId,
      ),
    );
  }

  // [V1/V2 discard] DELETE /api/v1/orders/:orderId/items/:ringItemId/versions/draft
  @Delete(':orderId/items/:ringItemId/versions/draft')
  @HttpCode(HttpStatus.OK)
  @ApiDiscardRingItemDesignDraftDocs()
  discardRingItemDesignDraft(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Query() query: DiscardRingItemDesignDraftQueryDto,
  ) {
    return this.orderingClient.discardRingItemDesignDraft(
      toDiscardRingItemDesignDraftGrpcRequest(
        toVerifiedActor(principal),
        orderId,
        ringItemId,
        query.expectedDraftVersionId,
      ),
    );
  }

  // [V1/V2 confirm] POST /api/v1/orders/:orderId/items/:ringItemId/design-confirmation
  @Post(':orderId/items/:ringItemId/design-confirmation')
  @HttpCode(HttpStatus.OK)
  @ApiConfirmRingItemDesignDocs()
  confirmRingItemDesign(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
    @Body() body: ConfirmRingItemDesignBodyDto,
  ) {
    return this.orderingClient.confirmRingItemDesign(
      toConfirmRingItemDesignGrpcRequest(
        toVerifiedActor(principal),
        orderId,
        ringItemId,
        body.expectedVersionId,
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-005] POST /api/v1/orders/:orderId/cancel (and /cancel-requests)
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Post(':orderId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiCancelOrderDocs()
  async cancelOrder(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CancelOrderBodyDto,
  ) {
    await this.requireCancelPermission(principal);
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.cancelOrder(
      toCancelOrderGrpcRequest(actor, orderId, body),
    );
  }

  @AllowGuest({ verified: true })
  @Post(':orderId/cancel-requests')
  @HttpCode(HttpStatus.OK)
  @ApiOrderCancellation(
    'Request cancellation (All-NONE after the Production Lock, or FP/SW after P1 and before it)',
  )
  async cancelOrderRequest(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CustomerCancellationRequestDto,
  ) {
    await this.requireCancelPermission(principal);
    return this.orderingClient.requestOrderCancellation({
      actor: toActorFromUserOrGuest(principal, guest),
      orderId,
      reason: body.reason,
      refundDestinationTransactionId: body.refundDestinationTransactionId,
    });
  }

  // C3 (WP10): accounts that paid my order, to choose where a cancellation refund goes.
  @AllowGuest({ verified: true })
  @Header('Cache-Control', 'private, no-store')
  @Get(':orderId/refund-destinations')
  @ApiListMyRefundDestinations()
  async listRefundDestinations(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    await this.requireCancelPermission(principal);
    return this.orderingClient.listMyRefundDestinations({
      actor: toActorFromUserOrGuest(principal, guest),
      orderId,
    });
  }

  private async requireCancelPermission(
    user: AuthenticatedPrincipal | undefined,
  ) {
    if (
      user &&
      !(await this.permissions.hasAllPermissions(user, [
        PERMISSIONS.ORDER_CANCEL_REQUEST_OWN,
      ]))
    )
      throw new ForbiddenException('Order cancellation is forbidden');
  }
}
