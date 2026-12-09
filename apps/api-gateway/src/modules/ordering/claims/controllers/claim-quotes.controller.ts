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
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AllowGuest } from '@app/common';
import { RequirePermissions } from '@app/auth';
import { PERMISSIONS } from '@app/contracts';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import {
  toActorFromUserOrGuest,
  toVerifiedActor,
} from '../../../../common/grpc/verified-actor';
import { OrderingGrpcClient } from '../../clients/ordering-grpc.client';
import { assertPaymentRedirectUrlsAllowed } from '../../payments/payment-redirect-url';
import {
  AcceptServiceQuoteResponseDto,
  CreateClaimPaymentLinkBodyDto,
  ListAdminClaimQuotesResponseDto,
  ListClaimPaymentsResponseDto,
  ListClaimQuotesResponseDto,
  PaymentLinkResponseDto,
} from '../dto';
import {
  ApiAcceptServiceQuote,
  ApiCreateClaimPaymentLink,
  ApiListAdminClaimQuotes,
  ApiListClaimPayments,
  ApiListClaimQuotes,
  ApiManageClaimServiceQuote,
  ApiPreviewClaimServiceQuote,
} from '../docs/claims.swagger';
import {
  toAcceptServiceQuoteGrpcRequest,
  toCreateClaimPaymentLinkGrpcRequest,
  toListClaimPaymentsGrpcRequest,
  toListClaimPaymentsResponseDto,
  toListClaimQuotesGrpcRequest,
} from '../mappers/claims-http.mapper';

import { CurrentGuest } from '../../../../common/decorators/current-guest.decorator';
import type { GatewayGuest } from '../../../../common/grpc/gateway-guest';
import {
  DeclineClaimServiceQuoteDto,
  ManageClaimServiceQuoteDto,
  PreviewClaimServiceQuoteDto,
} from '../dto/manage-claim-service-quote.dto';

@ApiTags('commerce-claims')
@Controller('claims')
export class ClaimQuotesController {
  constructor(
    private readonly orderingGrpcClient: OrderingGrpcClient,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------------------
  // [ORDER-024] View service quotes for a claim
  // ---------------------------------------------------------------------------
  @Get(':claimId/quotes')
  @AllowGuest({ verified: true })
  @ApiListClaimQuotes()
  async listClaimQuotes(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
  ): Promise<ListClaimQuotesResponseDto> {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingGrpcClient.listClaimQuotes(
      toListClaimQuotesGrpcRequest(claimId, actor),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-025] Customer accepts a service quote
  // ---------------------------------------------------------------------------
  @Post(':claimId/quotes/:quoteId/accept')
  @AllowGuest({ verified: true })
  @ApiAcceptServiceQuote()
  async acceptServiceQuote(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
  ): Promise<AcceptServiceQuoteResponseDto> {
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingGrpcClient.acceptServiceQuote(
      toAcceptServiceQuoteGrpcRequest(claimId, quoteId, actor),
    );
  }

  // ---------------------------------------------------------------------------
  // [ORDER-026] Customer creates payment link for service quote
  // ---------------------------------------------------------------------------
  @Post(':claimId/payments')
  @AllowGuest({ verified: true })
  @HttpCode(HttpStatus.CREATED)
  @ApiCreateClaimPaymentLink()
  async createClaimPaymentLink(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: CreateClaimPaymentLinkBodyDto,
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
  ): Promise<PaymentLinkResponseDto> {
    assertPaymentRedirectUrlsAllowed(
      body,
      this.config.get<string[]>('apiGateway.mobileRedirectUris') ?? [],
    );
    const actor = toActorFromUserOrGuest(principal, guest);
    return this.orderingGrpcClient.createClaimPaymentLink(
      toCreateClaimPaymentLinkGrpcRequest(claimId, body, actor),
    );
  }

  // ---------------------------------------------------------------------------
  // Customer reads the service-fee payment attempts of a claim (read-only)
  // ---------------------------------------------------------------------------
  @Get(':claimId/payments')
  @AllowGuest({ verified: true })
  @ApiListClaimPayments()
  async listClaimPayments(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
  ): Promise<ListClaimPaymentsResponseDto> {
    const actor = toActorFromUserOrGuest(principal, guest);
    return toListClaimPaymentsResponseDto(
      await this.orderingGrpcClient.listClaimPayments(
        toListClaimPaymentsGrpcRequest(claimId, actor),
      ),
    );
  }

  @Post(':claimId/quotes/:quoteId/decline')
  @AllowGuest({ verified: true })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline the current service quote' })
  decline(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
    @Body() body: DeclineClaimServiceQuoteDto,
    @CurrentUser() principal: AuthenticatedPrincipal | undefined,
    @CurrentGuest() guest: GatewayGuest | undefined,
  ) {
    return this.orderingGrpcClient.declineClaimServiceQuote({
      claimId,
      quoteId,
      reason: body.reason,
      actor: toActorFromUserOrGuest(principal, guest),
    });
  }
}

@ApiTags('commerce-claims')
@Controller('admin/claims')
export class AdminClaimQuotesController {
  constructor(private readonly orderingClient: OrderingGrpcClient) {}

  @Get(':claimId/quotes')
  @RequirePermissions(PERMISSIONS.CLAIM_SERVICE_QUOTE_MANAGE)
  @ApiListAdminClaimQuotes()
  async list(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ): Promise<ListAdminClaimQuotesResponseDto> {
    const response = await this.orderingClient.listAdminClaimQuotes({
      claimId,
      actor: toVerifiedActor(principal),
    });
    return {
      quotes: response.quotes.map(({ quote, ...payment }) => ({
        ...quote,
        payment: {
          status: payment.paymentStatus,
          paidAmount: payment.paidAmount,
          refundedAmount: payment.refundedAmount,
          pendingAmount: payment.pendingAmount,
        },
      })),
    };
  }

  @Post(':claimId/service-quotes/preview')
  @RequirePermissions(PERMISSIONS.CLAIM_SERVICE_QUOTE_MANAGE)
  @HttpCode(HttpStatus.OK)
  @ApiPreviewClaimServiceQuote()
  preview(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: PreviewClaimServiceQuoteDto,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.previewClaimServiceQuote({
      action: body.action,
      decisionEventId: body.decisionEventId,
      expectedQuoteId: body.expectedQuoteId,
      quantity: body.quantity,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }

  @Post(':claimId/service-quotes')
  @RequirePermissions(PERMISSIONS.CLAIM_SERVICE_QUOTE_MANAGE)
  @HttpCode(HttpStatus.OK)
  @ApiManageClaimServiceQuote()
  manage(
    @Param('claimId', ParseUUIDPipe) claimId: string,
    @Body() body: ManageClaimServiceQuoteDto,
    @CurrentUser() principal: AuthenticatedPrincipal,
  ) {
    return this.orderingClient.manageClaimServiceQuote({
      ...body,
      claimId,
      actor: toVerifiedActor(principal),
    });
  }
}
