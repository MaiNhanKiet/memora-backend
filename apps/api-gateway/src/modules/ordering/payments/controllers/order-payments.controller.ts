import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { AllowGuest } from '@app/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import { CreateOrderPaymentLinkBodyDto } from '../dto';
import { assertPaymentRedirectUrlsAllowed } from '../payment-redirect-url';
import {
  ApiCreateOrderPaymentLink,
  ApiGetOrderPaymentByIdDocs,
  ApiListOrderPaymentsDocs,
} from '../docs/payments.swagger';
import {
  toCreateOrderPaymentLinkGrpcRequest,
  toGetOrderPaymentByIdGrpcRequest,
  toListOrderPaymentsGrpcRequest,
} from '../mappers/payments-http.mapper';

@ApiTags('commerce-orders')
@Controller('orders')
export class OrderPaymentsController {
  constructor(
    private readonly orderingClient: OrderingGrpcClient,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------------------
  // [ORDER-016] POST /api/v1/orders/:orderId/payments
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Post(':orderId/payments')
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateOrderPaymentLink()
  async createOrderPaymentLink(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: CreateOrderPaymentLinkBodyDto,
  ) {
    assertPaymentRedirectUrlsAllowed(
      body,
      this.config.get<string[]>('apiGateway.mobileRedirectUris') ?? [],
    );
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.createOrderPaymentLink(
      toCreateOrderPaymentLinkGrpcRequest(orderId, body, actor),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-017] GET /api/v1/orders/:orderId/payments
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Get(':orderId/payments')
  @ApiListOrderPaymentsDocs()
  async listOrderPayments(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.listOrderPayments(
      toListOrderPaymentsGrpcRequest(actor, orderId),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-018] GET /api/v1/orders/:orderId/payments/:transactionId
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Get(':orderId/payments/:transactionId')
  @ApiGetOrderPaymentByIdDocs()
  async getOrderPaymentById(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.getOrderPaymentById(
      toGetOrderPaymentByIdGrpcRequest(actor, orderId, transactionId),
    );
  }
}
