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
import { ApiTags } from '@nestjs/swagger';
import { AllowGuest } from '@app/common';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import { toActorFromUserOrGuest } from '../../../../common/grpc/verified-actor';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import { ConfirmFinalQuoteBodyDto, RejectFinalQuoteBodyDto } from '../dto';
import {
  ApiConfirmFinalQuoteDocs,
  ApiGetOrderFinalConfirmationsDocs,
  ApiGetOrderQuoteByIdDocs,
  ApiListOrderQuotesDocs,
  ApiRejectFinalQuoteDocs,
} from '../docs/order-quotes.swagger';
import {
  toConfirmFinalQuoteGrpcRequest,
  toGetOrderFinalConfirmationsGrpcRequest,
  toGetOrderQuoteByIdGrpcRequest,
  toListOrderQuotesGrpcRequest,
  toRejectFinalQuoteGrpcRequest,
} from '../mappers/order-quotes-http.mapper';

@ApiTags('commerce-orders')
@Controller('orders')
export class OrderQuotesController {
  constructor(private readonly orderingClient: OrderingGrpcClient) {}

  // ---------------------------------------------------------------------------
  // [ORDER-010] GET /api/v1/orders/:orderId/quotes
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Get(':orderId/quotes')
  @ApiListOrderQuotesDocs()
  async listOrderQuotes(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.listOrderQuotes(
      toListOrderQuotesGrpcRequest(actor, orderId),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-013 Part B] GET /api/v1/orders/:orderId/quotes/:quoteId
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Get(':orderId/quotes/:quoteId')
  @ApiGetOrderQuoteByIdDocs()
  async getOrderQuoteById(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.getOrderQuoteById(
      toGetOrderQuoteByIdGrpcRequest(actor, orderId, quoteId),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-014] POST /api/v1/orders/:orderId/final-confirmations (and /quotes/confirm)
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Post(':orderId/final-confirmations')
  @HttpCode(HttpStatus.OK)
  @ApiConfirmFinalQuoteDocs()
  async confirmFinalQuote(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: ConfirmFinalQuoteBodyDto,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.confirmFinalQuote(
      toConfirmFinalQuoteGrpcRequest(actor, orderId, body),
    );
  }

  @AllowGuest({ verified: true })
  @Post(':orderId/quotes/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiConfirmFinalQuoteDocs()
  async confirmFinalQuoteAlias(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: ConfirmFinalQuoteBodyDto,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.confirmFinalQuote(
      toConfirmFinalQuoteGrpcRequest(actor, orderId, body),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-015 Part B] POST /api/v1/orders/:orderId/quotes/reject
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Post(':orderId/quotes/reject')
  @HttpCode(HttpStatus.OK)
  @ApiRejectFinalQuoteDocs()
  async rejectFinalQuote(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() body: RejectFinalQuoteBodyDto,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.rejectFinalQuote(
      toRejectFinalQuoteGrpcRequest(actor, orderId, body),
    );
  }

  @AllowGuest({ verified: true })
  @Post(':orderId/quotes/:quoteId/reject')
  @HttpCode(HttpStatus.OK)
  @ApiRejectFinalQuoteDocs()
  async rejectFinalQuoteWithParam(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
    @Body() body: RejectFinalQuoteBodyDto,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.rejectFinalQuote(
      toRejectFinalQuoteGrpcRequest(actor, orderId, body, quoteId),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-015 Part A] GET /api/v1/orders/:orderId/final-confirmations
  // ---------------------------------------------------------------------------
  @AllowGuest({ verified: true })
  @Get(':orderId/final-confirmations')
  @ApiGetOrderFinalConfirmationsDocs()
  async getOrderFinalConfirmations(
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingClient.getOrderFinalConfirmations(
      toGetOrderFinalConfirmationsGrpcRequest(actor, orderId),
    );
  }
}
