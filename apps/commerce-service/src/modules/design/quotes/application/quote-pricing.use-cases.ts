import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
  type ErrorReason,
} from '@app/common';
import {
  MAX_PRICE_VND,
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
import {
  priceCustomRing,
  type PricedCustomRing,
} from '../../../shared/price-book/custom-estimate';
import {
  STUDIO_CATALOG,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import { toCustomRing } from '../../shared/application/to-custom-ring';
import {
  neededStock,
  stockIssues,
} from '../../../shared/cart-rings/stock-issues';
import { whyNotQuotable, type QuoteRequest } from '../domain/quote-request';
import { vietnamDayEnd } from '../../shared/domain/vietnam-day';
import { refusal, requireChanged } from './quote-errors';
import { readDraft, readReturnReason, type QuoteDraft } from './quote-input';
import { QUOTE_MARKET, type QuoteMarketReader } from './quote-market.port';
import { QuoteNotices } from './quote-notices';
import { listPage, requireRequest } from './quote-lookup';
import { QUOTE_REPOSITORY, type QuoteRepository } from './quote.repository';
import { QuoteViews } from './quote-views';

interface PreparedQuote extends PricedCustomRing {
  readonly request: QuoteRequest;
  readonly draft: QuoteDraft;
  readonly validUntil: Date;
  readonly at: Date;
  /** Why it cannot be sent. */
  readonly issues: readonly ErrorReason[];
}

/** The work of a Manager. The Gateway has checked `quote.approve`. */
@Injectable()
export class QuotePricingUseCases {
  constructor(
    @Inject(QUOTE_REPOSITORY) private readonly quotes: QuoteRepository,
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    @Inject(QUOTE_MARKET) private readonly market: QuoteMarketReader,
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
    const { ring, technicalSpec, approvedVariantId: blankId } = request;
    if (refused || !technicalSpec) {
      throw refusal(refused ?? QUOTE_REASONS.NOT_APPROVED);
    }
    const draft = readDraft(input, {
      now: at,
      needsWorkshop: blankId === undefined,
    });
    const [catalog, validDays] = await Promise.all([
      this.catalog.read('', [{ ...ring, engravings: [] }]),
      draft.validDays ?? this.settings.get('quote_valid_days'),
    ]);
    const custom = toCustomRing({ ...ring, quantity: 1 }, catalog);
    const { prices, stock } = await this.market.read({
      at,
      materialId: custom.material?.id,
      blankId,
      gemstoneIds: ring.stones.map(({ gemstoneId }) => gemstoneId),
      engravingTypes: ring.engravings.map(({ engravingType }) => engravingType),
    });
    const priced = priceCustomRing(
      custom,
      { weightG: String(technicalSpec.weightG), labor: draft.laborVnd },
      prices,
    );
    // The price is for one ring, so the stock is asked for one: how many comes with the order.
    const use = { blankId, stones: ring.stones, quantity: 1 };
    return {
      ...priced,
      request,
      draft,
      at,
      validUntil: vietnamDayEnd(at, validDays),
      issues: [
        ...priced.missing,
        ...totalIssues(priced.totalVnd),
        ...stockIssues(
          use,
          { stock, gemstones: catalog.gemstones },
          neededStock([use]),
        ),
      ],
    };
  }

  private async show(request: QuoteRequest): Promise<QuotePricing> {
    const [pricing] = await this.views.forManager([request], {
      withModels: true,
    });
    return pricing;
  }
}

function totalIssues(totalVnd: bigint | undefined): ErrorReason[] {
  if (totalVnd === undefined) return [];
  if (totalVnd > 0n && totalVnd <= BigInt(MAX_PRICE_VND)) return [];
  return [
    {
      code: 'TOTAL_OUT_OF_RANGE',
      message: `Tổng giá phải từ 1 đến ${MAX_PRICE_VND.toLocaleString('vi-VN')} đ`,
      field: 'laborVnd',
    },
  ];
}
