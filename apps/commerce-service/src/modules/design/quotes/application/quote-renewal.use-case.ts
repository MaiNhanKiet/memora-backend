import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ReasonedException, type ErrorReason } from '@app/common';
import {
  QUOTE_REASONS,
  type QuoteAnswerRequest,
  type QuoteVersion,
} from '@app/contracts';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import {
  STUDIO_CATALOG,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import { reviewDesign } from '../../shared/domain/review-design';
import {
  needsManager,
  renewalTerms,
  whyNotRenewable,
} from '../domain/quote-renewal';
import { waitsForRenewal, type QuoteRequest } from '../domain/quote-request';
import { blankProblem } from './blank-problem';
import { refusal, requireChanged } from './quote-errors';
import { QuoteNotices } from './quote-notices';
import { QuotePrices } from './quote-prices';
import { QUOTE_REPOSITORY, type QuoteRepository } from './quote.repository';
import { QuoteViews } from './quote-views';

/**
 * A new price for a version whose quote expired. The ring is the same, so no Jeweler looks at it again:
 * everything is priced as of now, only the labor and the days to make it come from the last quote.
 */
@Injectable()
export class QuoteRenewalUseCase {
  constructor(
    @Inject(QUOTE_REPOSITORY) private readonly quotes: QuoteRepository,
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    private readonly prices: QuotePrices,
    private readonly views: QuoteViews,
    private readonly notices: QuoteNotices,
  ) {}

  async renew(
    { actor, quoteId }: QuoteAnswerRequest,
    now = new Date(),
  ): Promise<QuoteVersion> {
    const { customerId } = requireSignedInCustomer(actor);
    const request = isUUID(quoteId)
      ? await this.quotes.findQuoted(customerId, quoteId)
      : undefined;
    if (!request) throw refusal(QUOTE_REASONS.NOT_FOUND);
    const renewed = await this.renewed(customerId, request, quoteId, now);
    const [version] = await this.views.forCustomer(customerId, [renewed]);
    return version;
  }

  private async renewed(
    customerId: string,
    request: QuoteRequest,
    quoteId: string,
    now: Date,
  ): Promise<QuoteRequest> {
    const refused = whyNotRenewable(request, quoteId, now);
    if (refused) throw refusal(refused);
    if (waitsForRenewal(request)) return request;

    const isBlankUsable = await this.requireSameRing(customerId, request);
    const [last] = request.quotes;
    const terms = renewalTerms(last, now);
    const { lines, totalVnd, validUntil, issues } = await this.prices.price(
      request,
      terms,
      now,
    );
    if (issues.length > 0 || totalVnd === undefined) {
      throw notPossible(QUOTE_REASONS.NOT_POSSIBLE, issues);
    }
    if (!isBlankUsable || needsManager(request, last, now)) {
      const asked = requireChanged(
        await this.quotes.askRenewal(customerId, quoteId),
      );
      this.notices.renewalAsked(asked);
      return asked;
    }
    const quoted = requireChanged(
      await this.quotes.send(request.id, {
        managerId: last.createdBy.userId,
        renewal: { customerId, quoteId },
        reviewedAt: request.reviewedAt,
        priceVnd: totalVnd,
        lines,
        expectedCompletionDate: terms.expectedCompletionDate,
        validUntil,
      }),
    );
    this.notices.renewed(quoted);
    return quoted;
  }

  /**
   * 412 when something the customer chose is gone: only another design helps then. False when only the
   * blank of the Jeweler is gone, which the store can replace.
   */
  private async requireSameRing(
    customerId: string,
    { ring, approvedVariantId }: QuoteRequest,
  ): Promise<boolean> {
    const catalog = await this.catalog.read(customerId, [
      ring,
      { ringVariantId: approvedVariantId, stones: [], engravings: [] },
    ]);
    const issues = reviewDesign(
      { ...ring, designType: 'CUSTOM', quantity: 1 },
      catalog,
    ).all;
    if (issues.length > 0) {
      throw notPossible(QUOTE_REASONS.DESIGN_INCOMPLETE, issues);
    }
    return (
      approvedVariantId === undefined ||
      blankProblem(approvedVariantId, ring, catalog) === undefined
    );
  }
}

function notPossible(code: string, issues: readonly ErrorReason[]) {
  return new ReasonedException(HttpStatus.PRECONDITION_FAILED, code, issues);
}
