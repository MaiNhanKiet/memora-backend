import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import { OrderBuyers } from '../../shared/order-buyers';
import {
  ApiGetOrderPaymentDocs,
  ApiListOrderPaymentsDocs,
  ApiOpenDepositDocs,
} from '../docs/order-payments.swagger';
import {
  OpenDepositBodyDto,
  type DepositDto,
  type OrderPaymentDto,
} from '../dto/order-payment.dto';
import {
  toDepositDto,
  toOrderPaymentDto,
} from '../mappers/order-payment-http.mapper';
import { assertPaymentRedirectUrlsAllowed } from '../payment-redirect-url';
import { FoundDepositsService } from '../services/found-deposits.service';

@ApiTags('commerce-orders')
@Controller('orders/:orderId/payments')
@ApiAllowGuest({ verified: true })
export class OrderPaymentsController {
  constructor(
    private readonly orders: OrdersGrpcClient,
    private readonly buyers: OrderBuyers,
    private readonly foundDeposits: FoundDepositsService,
    private readonly config: ConfigService,
  ) {}

  @Post()
  @Header('Cache-Control', 'private, no-store')
  @ApiOpenDepositDocs()
  async openDeposit(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: OpenDepositBodyDto,
  ): Promise<DepositDto> {
    assertPaymentRedirectUrlsAllowed(
      body,
      this.config.get<string[]>('apiGateway.mobileRedirectUris') ?? [],
    );
    const order = { actor: await this.buyers.require(user, guest), orderId };
    const { returnUrl, cancelUrl } = body;
    return toDepositDto(
      await this.foundDeposits.watch(
        order,
        this.orders.openDeposit({ ...order, returnUrl, cancelUrl }),
      ),
    );
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiListOrderPaymentsDocs()
  async list(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<OrderPaymentDto[]> {
    const actor = toActorFromUserOrGuest(user, guest);
    const { items = [] } = await this.orders.listOrderPayments({
      actor,
      orderId,
    });
    return items.map(toOrderPaymentDto);
  }

  @Get(':paymentId')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetOrderPaymentDocs()
  async get(
    @CurrentUser() user: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ): Promise<OrderPaymentDto> {
    const actor = toActorFromUserOrGuest(user, guest);
    return toOrderPaymentDto(
      await this.orders.getOrderPayment({ actor, orderId, paymentId }),
    );
  }
}
