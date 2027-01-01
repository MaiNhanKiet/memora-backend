import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  QUOTE_REASONS,
  type PaginatedGrpcResult,
  type QuoteDraftRequest,
  type QuotePreview,
  type QuotePricing,
  type QuoteRequestActionRequest,
  type QuoteReturnRequest,
  type QuoteStaffListRequest,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { whyNotQuotable, type QuoteRequest } from '../domain/quote-request';
import { refusal, requireChanged } from './quote-errors';
import { readDraft, readReturnReason, type QuoteDraft } from './quote-input';
import { QuoteNotices } from './quote-notices';
import { QuotePrices, type QuotePrice } from './quote-prices';
import { listPage, requireRequest } from './quote-lookup';
import { QUOTE_REPOSITORY, type QuoteRepository } from './quote.repository';
import { QuoteViews } from './quote-views';

interface PreparedQuote extends QuotePrice {
  readonly request: QuoteRequest;
  readonly draft: QuoteDraft;
  readonly at: Date;
}

/** The work of a Manager. The Gateway has checked `quote.approve`. */
@Injectable()
export class QuotePricingUseCases {
  constructor(
    @Inject(QUOTE_REPOSITORY) private readonly quotes: QuoteRepository,
    private readonly prices: QuotePrices,
    private readonly settings: PlatformSettings,
    private readonly views: QuoteViews,
    private readonly notices: QuoteNotices,
  ) {}

  list(
    request: QuoteStaffListRequest,
  ): Promise<PaginatedGrpcResult<QuotePricing>> {
    requireUserActor(parseVerifiedActor(request.actor));
    return listPage(this.quotes, request, (requests) =>
      this.views.forManager(requests, { withModels: false }),
    );
  }

  async get({
    actor,
    requestId,
  }: QuoteRequestActionRequest): Promise<QuotePricing> {
    requireUserActor(parseVerifiedActor(actor));
    const request = await requireRequest(this.quotes, requestId);
    const [pricing, defaultValidDays] = await Promise.all([
      this.show(request),
      this.settings.get('quote_valid_days'),
    ]);
    return { ...pricing, defaultValidDays };
  }

  async preview(request: QuoteDraftRequest): Promise<QuotePreview> {
    requireUserActor(parseVerifiedActor(request.actor));
    const quote = await this.prepare(request);
    return {
      lines: [...quote.lines],
      totalVnd: quote.totalVnd?.toString(),
      issues: [...quote.issues],
      validUntil: quote.validUntil.toISOString(),
      pricedAt: quote.at.toISOString(),
    };
  }

  async send(input: QuoteDraftRequest): Promise<QuotePricing> {
    const { userId } = requireUserActor(parseVerifiedActor(input.actor));
    const { request, draft, lines, totalVnd, validUntil, issues } =
      await this.prepare(input);
    if (issues.length > 0 || totalVnd === undefined) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        QUOTE_REASONS.NOT_POSSIBLE,
        issues,
      );
    }
    const quoted = requireChanged(
      await this.quotes.send(request.id, {
        managerId: userId,
        reviewedAt: request.reviewedAt,
        priceVnd: totalVnd,
        lines,
        managerNote: draft.managerNote,
        workshop: draft.workshop,
        expectedCompletionDate: draft.expectedCompletionDate,
        validUntil,
      }),
    );
    this.notices.quoted(quoted);
    return this.show(quoted);
  }

  async returnToReview({
    actor,
    requestId,
    reason,
  }: QuoteReturnRequest): Promise<QuotePricing> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    const why = readReturnReason(reason);
    const { id } = await requireRequest(this.quotes, requestId);
    const returned = requireChanged(
      await this.quotes.returnToReview(id, userId, why),
    );
    this.notices.reviewNeeded(returned, new Date());
    return this.show(returned);
  }

  private async prepare(input: QuoteDraftRequest): Promise<PreparedQuote> {
    const at = new Date();
    const request = await requireRequest(this.quotes, input.requestId);
    const refused = whyNotQuotable(request, at);
    if (refused) throw refusal(refused);
    const draft = readDraft(input, {
      now: at,
      needsWorkshop: request.approvedVariantId === undefined,
    });
    return {
      ...(await this.prices.price(request, draft, at)),
      request,
      draft,
      at,
    };
  }

  private async show(request: QuoteRequest): Promise<QuotePricing> {
    const [pricing] = await this.views.forManager([request], {
      withModels: true,
    });
    return pricing;
  }
}
