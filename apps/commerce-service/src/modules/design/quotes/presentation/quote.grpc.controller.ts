import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  QUOTE_SERVICE_NAME,
  type DesignRequest,
  type EngravingWave,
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
  type QuoteStaffListRequest,
  type QuoteVersion,
  type QuoteVersionListResponse,
  type QuoteWaveRequest,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { CustomerQuotesUseCases } from '../application/customer-quotes.use-cases';
import { QuotePricingUseCases } from '../application/quote-pricing.use-cases';
import { QuoteRenewalUseCase } from '../application/quote-renewal.use-case';
import { QuoteReviewUseCases } from '../application/quote-review.use-cases';
import { QuoteWaveUseCase } from '../application/quote-wave.use-case';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class QuoteGrpcController {
  constructor(
    private readonly customer: CustomerQuotesUseCases,
    private readonly review: QuoteReviewUseCases,
    private readonly pricing: QuotePricingUseCases,
    private readonly waves: QuoteWaveUseCase,
    private readonly renewals: QuoteRenewalUseCase,
  ) {}

  @GrpcMethod(QUOTE_SERVICE_NAME, 'RequestQuote')
  requestQuote(request: QuoteCreateRequest): Promise<QuoteVersion> {
    return this.customer.request(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'ListQuoteVersions')
  listQuoteVersions(request: DesignRequest): Promise<QuoteVersionListResponse> {
    return this.customer.list(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'CancelQuoteRequest')
  cancelQuoteRequest(
    request: QuoteRequestActionRequest,
  ): Promise<QuoteVersion> {
    return this.customer.cancel(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'RestoreQuoteVersion')
  restoreQuoteVersion(
    request: QuoteRequestActionRequest,
  ): Promise<QuoteVersion> {
    return this.customer.restore(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'AcceptQuote')
  acceptQuote(request: QuoteAnswerRequest): Promise<QuoteVersion> {
    return this.customer.accept(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'RejectQuote')
  rejectQuote(request: QuoteAnswerRequest): Promise<QuoteVersion> {
    return this.customer.reject(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'RenewQuote')
  renewQuote(request: QuoteAnswerRequest): Promise<QuoteVersion> {
    return this.renewals.renew(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'ListQuoteReviews')
  listQuoteReviews(
    request: QuoteStaffListRequest,
  ): Promise<PaginatedGrpcResult<QuoteReview>> {
    return this.review.list(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'GetQuoteReview')
  getQuoteReview(request: QuoteRequestActionRequest): Promise<QuoteReview> {
    return this.review.get(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'AssessQuoteRequest')
  assessQuoteRequest(request: QuoteAssessRequest): Promise<QuoteReview> {
    return this.review.assess(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'DrawQuoteWave')
  drawQuoteWave(request: QuoteWaveRequest): Promise<EngravingWave> {
    return this.waves.draw(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'ListQuotePricings')
  listQuotePricings(
    request: QuoteStaffListRequest,
  ): Promise<PaginatedGrpcResult<QuotePricing>> {
    return this.pricing.list(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'GetQuotePricing')
  getQuotePricing(request: QuoteRequestActionRequest): Promise<QuotePricing> {
    return this.pricing.get(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'PreviewQuote')
  previewQuote(request: QuoteDraftRequest): Promise<QuotePreview> {
    return this.pricing.preview(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'SendQuote')
  sendQuote(request: QuoteDraftRequest): Promise<QuotePricing> {
    return this.pricing.send(request);
  }

  @GrpcMethod(QUOTE_SERVICE_NAME, 'ReturnQuoteRequest')
  returnQuoteRequest(request: QuoteReturnRequest): Promise<QuotePricing> {
    return this.pricing.returnToReview(request);
  }
}
