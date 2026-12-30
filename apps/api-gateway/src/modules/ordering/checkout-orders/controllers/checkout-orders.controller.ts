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
  Put,
  Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import type { SuccessResponse } from '@app/common';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { toGrpcPagination } from '../../../../common/mappers/grpc-pagination.mapper';
import { toPaginatedSuccessResponse } from '../../../../common/mappers/paginated-success.mapper';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import { assertPaymentRedirectUrlsAllowed } from '../../payments/payment-redirect-url';
import { FoundDepositsService } from '../../payments/services/found-deposits.service';
import { OrderBuyers } from '../../shared/order-buyers';
import {
  ApiCancelOrderDocs,
  ApiChangeFulfillmentDocs,
  ApiGetOrderDocs,
  ApiGetOrderPickupCodeDocs,
  ApiGetOrderRingDocs,
  ApiGetOrderTimelineDocs,
  ApiListOrdersDocs,
  ApiPlaceOrderDocs,
  ApiPreviewOrderDocs,
  ApiRenewOrderPickupCodeDocs,
} from '../docs/checkout-orders.swagger';
import {
  CancelOrderBodyDto,
  ChangeFulfillmentBodyDto,
  ListOrdersQueryDto,
  PlaceOrderBodyDto,
  PreviewOrderBodyDto,
} from '../dto/orders.request.dto';
import type {
  OrderDto,
  OrderListItemDto,
  OrderPickupCodeDto,
  OrderPreviewDto,
  OrderRingDto,
  OrderTimelineEntryDto,
  PlacedOrderDto,
} from '../dto/orders.response.dto';
import {
  toFulfillmentFields,
  toOrderDto,
  toOrderListItemDto,
  toOrderPreviewDto,
  toOrderRingDto,
  toPlacedOrderDto,
  toPlaceFields,
  toPreviewFields,
} from '../mappers/orders-http.mapper';

@ApiTags('commerce-orders')
@Controller('orders')
@ApiAllowGuest({ verified: true })
export class CheckoutOrdersController {
  constructor(
    private readonly orders: OrdersGrpcClient,
    private readonly buyers: OrderBuyers,
    private readonly foundDeposits: FoundDepositsService,
    private readonly config: ConfigService,
  ) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiPreviewOrderDocs()
  async preview(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() body: PreviewOrderBodyDto,
  ): Promise<OrderPreviewDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toOrderPreviewDto(
      await this.orders.previewOrder({ actor, ...toPreviewFields(body) }),
    );
  }

  @Post()
  @Header('Cache-Control', 'private, no-store')
  @ApiPlaceOrderDocs()
  async place(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Body() body: PlaceOrderBodyDto,
  ): Promise<PlacedOrderDto> {
    assertPaymentRedirectUrlsAllowed(
      body,
      this.config.get<string[]>('apiGateway.mobileRedirectUris') ?? [],
    );
    const actor = await this.buyers.requireWithContact(
      user,
      guest,
      body.guestEmail ?? undefined,
    );
    return toPlacedOrderDto(
      await this.orders.placeOrder({ actor, ...toPlaceFields(body) }),
    );
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListOrdersDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Query() query: ListOrdersQueryDto,
  ): Promise<SuccessResponse<OrderListItemDto[]>> {
    const { data = [], pagination } = await this.orders.listOrders({
      actor: toActorFromUserOrGuest(user, guest),
      pagination: toGrpcPagination(query),
      status: query.status,
    });
    return toPaginatedSuccessResponse({
      data: data.map(toOrderListItemDto),
      pagination,
    });
  }

  @Get(':orderId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOrderDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toOrderDto(await this.orders.getOrder({ actor, orderId }));
  }

  @Get(':orderId/pickup-code')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOrderPickupCodeDocs()
  async pickupCode(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderPickupCodeDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    const { code, expiresAt } = await this.orders.getOrderPickupCode({
      actor,
      orderId,
    });
    return { code, expiresAt };
  }

  @Post(':orderId/pickup-code')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @ApiRenewOrderPickupCodeDocs()
  async renewPickupCode(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderPickupCodeDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    const { code, expiresAt } = await this.orders.renewOrderPickupCode({
      actor,
      orderId,
    });
    return { code, expiresAt };
  }

  @Get(':orderId/timeline')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOrderTimelineDocs()
  async timeline(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderTimelineEntryDto[]> {
    const actor = toActorFromUserOrGuest(user, guest);
    const { items = [] } = await this.orders.getOrderTimeline({
      actor,
      orderId,
    });
    return items.map(({ code, at }) => ({ code, at }));
  }

  @Get(':orderId/items/:ringItemId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOrderRingDocs()
  async ring(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('ringItemId', ParseUUIDPipe) ringItemId: string,
  ): Promise<OrderRingDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toOrderRingDto(
      await this.orders.getOrderRing({ actor, orderId, ringItemId }),
    );
  }

  @Post(':orderId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiCancelOrderDocs()
  async cancel(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() { reason }: CancelOrderBodyDto,
  ): Promise<OrderDto> {
    const order = { actor: await this.buyers.require(user, guest), orderId };
    return toOrderDto(
      await this.foundDeposits.watch(
        order,
        this.orders.cancelOrder({ ...order, reason: reason ?? undefined }),
      ),
    );
  }

  @Put(':orderId/fulfillment-method')
  @ApiChangeFulfillmentDocs()
  async changeFulfillment(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: ChangeFulfillmentBodyDto,
  ): Promise<OrderDto> {
    const order = { actor: await this.buyers.require(user, guest), orderId };
    return toOrderDto(
      await this.foundDeposits.watch(
        order,
        this.orders.changeFulfillment({
          ...order,
          ...toFulfillmentFields(body),
          recipientName: body.recipientName,
          recipientPhone: body.recipientPhone,
        }),
      ),
    );
  }
}
