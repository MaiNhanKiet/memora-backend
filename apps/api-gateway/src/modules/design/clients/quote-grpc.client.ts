import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  DESIGN_PACKAGE,
  QUOTE_SERVICE_NAME,
  SETTING_REASONS,
  type DesignRequest,
  type PaginatedGrpcResult,
  type QuoteAnswerRequest,
  type QuoteAssessRequest,
  type QuoteCreateRequest,
  type QuoteDraftRequest,
  type QuotePreview,
  type QuotePricing,
  type QuoteRequestActionRequest,
  type QuoteReturnRequest,
  type QuoteReview,
  type QuoteServiceClient,
  type QuoteStaffListRequest,
  type QuoteVersion,
  type QuoteVersionListResponse,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const QUOTE_GRPC_CLIENT = 'QUOTE_GRPC_CLIENT';

export function quoteGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: QUOTE_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: DESIGN_PACKAGE,
    protoFile: 'design/v1/quote.proto',
    optional: true,
  });
}

@Injectable()
export class QuoteGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private service!: QuoteServiceClient;

  constructor(
    @Inject(QUOTE_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [SETTING_REASONS.UNAVAILABLE],
    });
  }

  onModuleInit(): void {
    this.service =
      this.grpcClient.getService<QuoteServiceClient>(QUOTE_SERVICE_NAME);
  }

  requestQuote(request: QuoteCreateRequest): Promise<QuoteVersion> {
    return this.unary((metadata) =>
      this.service.requestQuote(request, metadata),
    );
  }

  listQuoteVersions(request: DesignRequest): Promise<QuoteVersionListResponse> {
    return this.unary((metadata) =>
      this.service.listQuoteVersions(request, metadata),
    );
  }

  cancelQuoteRequest(
    request: QuoteRequestActionRequest,
  ): Promise<QuoteVersion> {
    return this.unary((metadata) =>
      this.service.cancelQuoteRequest(request, metadata),
    );
  }

  acceptQuote(request: QuoteAnswerRequest): Promise<QuoteVersion> {
    return this.unary((metadata) =>
      this.service.acceptQuote(request, metadata),
    );
  }

  rejectQuote(request: QuoteAnswerRequest): Promise<QuoteVersion> {
    return this.unary((metadata) =>
      this.service.rejectQuote(request, metadata),
    );
  }

  listQuoteReviews(
    request: QuoteStaffListRequest,
  ): Promise<PaginatedGrpcResult<QuoteReview>> {
    return this.unary((metadata) =>
      this.service.listQuoteReviews(request, metadata),
    );
  }

  getQuoteReview(request: QuoteRequestActionRequest): Promise<QuoteReview> {
    return this.unary((metadata) =>
      this.service.getQuoteReview(request, metadata),
    );
  }

  assessQuoteRequest(request: QuoteAssessRequest): Promise<QuoteReview> {
    return this.unary((metadata) =>
      this.service.assessQuoteRequest(request, metadata),
    );
  }

  listQuotePricings(
    request: QuoteStaffListRequest,
  ): Promise<PaginatedGrpcResult<QuotePricing>> {
    return this.unary((metadata) =>
      this.service.listQuotePricings(request, metadata),
    );
  }

  getQuotePricing(request: QuoteRequestActionRequest): Promise<QuotePricing> {
    return this.unary((metadata) =>
      this.service.getQuotePricing(request, metadata),
    );
  }

  previewQuote(request: QuoteDraftRequest): Promise<QuotePreview> {
    return this.unary((metadata) =>
      this.service.previewQuote(request, metadata),
    );
  }

  sendQuote(request: QuoteDraftRequest): Promise<QuotePricing> {
    return this.unary((metadata) => this.service.sendQuote(request, metadata));
  }

  returnQuoteRequest(request: QuoteReturnRequest): Promise<QuotePricing> {
    return this.unary((metadata) =>
      this.service.returnQuoteRequest(request, metadata),
    );
  }
}
