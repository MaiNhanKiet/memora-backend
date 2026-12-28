import type {
  ManageClaimServiceQuoteRequest,
  DeclineClaimServiceQuoteRequest,
  PreviewClaimServiceQuoteRequest,
} from '@app/contracts';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import type {
  AcceptServiceQuoteRequest,
  AcceptServiceQuoteResponse,
  RequestOrderCancellationRequest,
  DecideOrderCancellationRequest,
  ResumeOrderCancellationRequest,
  GetOrderCancellationRequest,
  CommerceOrderingServiceClient,
  CreateClaimPaymentLinkRequest,
  ListAdminClaimQuotesRequest,
  ListAdminClaimQuotesResponse,
  ListClaimPaymentsRequest,
  ListClaimPaymentsResponse,
  ListClaimQuotesRequest,
  ListClaimQuotesResponse,
  PaymentLinkResponse,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const COMMERCE_ORDERING_GRPC_CLIENT = 'COMMERCE_ORDERING_GRPC_CLIENT';
/** A request to cancel reads the payment at PayOS. */
const CANCELLATION_RPC_TIMEOUT_MS = 20_000;

@Injectable()
export class OrderingGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private orderingService!: CommerceOrderingServiceClient;

  constructor(
    @Inject(COMMERCE_ORDERING_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.orderingService =
      this.grpcClient.getService<CommerceOrderingServiceClient>(
        'OrderingService',
      );
  }

  requestOrderCancellation(request: RequestOrderCancellationRequest) {
    return this.unary(
      (metadata) =>
        this.orderingService.requestOrderCancellation(request, metadata),
      CANCELLATION_RPC_TIMEOUT_MS,
    );
  }

  decideOrderCancellation(request: DecideOrderCancellationRequest) {
    return this.unary((metadata) =>
      this.orderingService.decideOrderCancellation(request, metadata),
    );
  }

  resumeOrderCancellation(request: ResumeOrderCancellationRequest) {
    return this.unary((metadata) =>
      this.orderingService.resumeOrderCancellation(request, metadata),
    );
  }

  getOrderCancellation(request: GetOrderCancellationRequest) {
    return this.unary((metadata) =>
      this.orderingService.getOrderCancellation(request, metadata),
    );
  }

  manageClaimServiceQuote(request: ManageClaimServiceQuoteRequest) {
    return this.unary((metadata) =>
      this.orderingService.manageClaimServiceQuote(request, metadata),
    );
  }

  previewClaimServiceQuote(request: PreviewClaimServiceQuoteRequest) {
    return this.unary((metadata) =>
      this.orderingService.previewClaimServiceQuote(request, metadata),
    );
  }

  declineClaimServiceQuote(request: DeclineClaimServiceQuoteRequest) {
    return this.unary((metadata) =>
      this.orderingService.declineClaimServiceQuote(request, metadata),
    );
  }

  listClaimQuotes(
    request: ListClaimQuotesRequest,
  ): Promise<ListClaimQuotesResponse> {
    return this.unary((metadata) =>
      this.orderingService.listClaimQuotes(request, metadata),
    );
  }

  listClaimPayments(
    request: ListClaimPaymentsRequest,
  ): Promise<ListClaimPaymentsResponse> {
    return this.unary((metadata) =>
      this.orderingService.listClaimPayments(request, metadata),
    );
  }

  listAdminClaimQuotes(
    request: ListAdminClaimQuotesRequest,
  ): Promise<ListAdminClaimQuotesResponse> {
    return this.unary((metadata) =>
      this.orderingService.listAdminClaimQuotes(request, metadata),
    );
  }

  acceptServiceQuote(
    request: AcceptServiceQuoteRequest,
  ): Promise<AcceptServiceQuoteResponse> {
    return this.unary((metadata) =>
      this.orderingService.acceptServiceQuote(request, metadata),
    );
  }

  createClaimPaymentLink(
    request: CreateClaimPaymentLinkRequest,
  ): Promise<PaymentLinkResponse> {
    return this.unary((metadata) =>
      this.orderingService.createClaimPaymentLink(request, metadata),
    );
  }
}
