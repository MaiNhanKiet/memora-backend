import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  ApprovedMeasures,
  Quote,
  QuotePricing,
  QuoteReview,
  QuoteVersion,
} from '@app/contracts';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import {
  toDesignParts,
  toDesignRing,
} from '../../shared/application/design-parts';
import {
  STUDIO_CATALOG,
  type CatalogNeeds,
  type ShownCatalog,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import { quoteStatusAt } from '../../../shared/ring-designs/quote-status';
import {
  respondBy,
  waitingSince,
  type ResponseRules,
} from '../domain/quote-deadline';
import { renewalTerms } from '../domain/quote-renewal';
import {
  stageOf,
  waitsForRenewal,
  type QuoteRequest,
  type SentQuote,
} from '../domain/quote-request';
import { responseRules } from './response-rules';

/**
 * A request as each of its three readers may see it. The customer: no cost, no supplier, not who did
 * what (DES-08). A Jeweler: no amount at all (DES-06). A Manager: everything but the recordings.
 */
@Injectable()
export class QuoteViews {
  private readonly logger = new Logger(QuoteViews.name);

  constructor(
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    private readonly settings: PlatformSettings,
  ) {}

  async forCustomer(
    customerId: string,
    requests: readonly QuoteRequest[],
  ): Promise<QuoteVersion[]> {
    const [catalog, rules] = await Promise.all([
      this.catalog.read(
        customerId,
        requests.map(({ ring }) => ring),
      ),
      this.rulesFor(requests),
    ]);
    const links = new AssetLinks();
    const now = new Date();
    const versions = requests.map((request) => ({
      ...toVersion(request, catalog, links, now),
      respondBy: deadlineOf(request, rules),
    }));
    await this.catalog.attachUrls(links.all);
    return versions;
  }

  /** `withModels`: with a link to the models of the customers, private ones included. */
  async forJeweler(
    requests: readonly QuoteRequest[],
    { withModels }: { withModels: boolean },
  ): Promise<QuoteReview[]> {
    // Staff never learn which recording a sound wave is made from (PER-09).
    const [catalog, rules] = await Promise.all([
      this.catalog.read(
        '',
        requests.flatMap(({ ring, approvedVariantId }): CatalogNeeds[] => [
          { ...ring, engravings: [] },
          { ringVariantId: approvedVariantId, stones: [], engravings: [] },
        ]),
      ),
      this.rulesFor(requests),
    ]);
    const links = new AssetLinks();
    const reviews = requests.map((request) => ({
      ...toReview(request, catalog, links),
      respondBy: deadlineOf(request, rules),
    }));
    await Promise.all([
      this.catalog.attachUrls(links.all),
      withModels &&
        this.catalog.attachModelUrls(
          reviews.flatMap(({ design }) => design.glb ?? []),
        ),
    ]);
    return reviews;
  }

  async forManager(
    requests: readonly QuoteRequest[],
    options: { withModels: boolean },
  ): Promise<QuotePricing[]> {
    const reviews = await this.forJeweler(requests, options);
    const now = new Date();
    return requests.map((request, index) => ({
      review: reviews[index],
      estimate: request.estimate,
      renewal: toRenewal(request, now),
      quotes: request.quotes.map((quote) => ({
        quote: toQuote(quote, now),
        workshopQuote: quote.workshop && {
          supplierName: quote.workshop.supplierName,
          blankCostVnd: quote.workshop.blankCostVnd.toString(),
          leadTimeDays: quote.workshop.leadTimeDays,
        },
        reason: quote.reason,
        createdBy: quote.createdBy,
        isAutomatic: quote.isAutomatic,
      })),
    }));
  }

  /** Undefined also when the settings cannot be read: an answer without its deadline is still right. */
  private async rulesFor(
    requests: readonly QuoteRequest[],
  ): Promise<ResponseRules | undefined> {
    if (!requests.some(waitingSince)) return undefined;
    try {
      return await responseRules(this.settings);
    } catch (error: unknown) {
      this.logger.warn(`Shown without a deadline (${codeOf(error)})`);
      return undefined;
    }
  }
}

function deadlineOf(
  request: QuoteRequest,
  rules: ResponseRules | undefined,
): string | undefined {
  const since = waitingSince(request);
  return since && rules && respondBy(since, rules).toISOString();
}

function toRenewal(request: QuoteRequest, now: Date): QuotePricing['renewal'] {
  if (!waitsForRenewal(request)) return undefined;
  const terms = renewalTerms(request.quotes[0], now);
  return { ...terms, laborVnd: terms.laborVnd.toString() };
}

function toVersion(
  request: QuoteRequest,
  catalog: ShownCatalog,
  links: AssetLinks,
  now: Date,
): QuoteVersion {
  const stage = stageOf(request);
  return {
    requestId: request.id,
    designId: request.designId,
    versionNo: request.versionNo,
    stage,
    design: toDesignParts(request.ring, catalog, links),
    estimate: request.estimate,
    customerNote: request.customerNote,
    // Any other note is between the Jeweler and the Manager.
    reviewNote:
      stage === 'NEEDS_CHANGES' || stage === 'REJECTED'
        ? request.note
        : undefined,
    quotes: request.quotes.map((quote) => toQuote(quote, now)),
    approvedMeasures: stage === 'QUOTED' ? measuresOf(request) : undefined,
    createdAt: request.createdAt.toISOString(),
  };
}

/** Not the days: those are between the Jeweler and the Manager. */
function measuresOf({
  technicalSpec: spec,
}: QuoteRequest): ApprovedMeasures | undefined {
  return (
    spec && {
      bandWidthMm: spec.bandWidthMm,
      bandThicknessMm: spec.bandThicknessMm,
      faceWidthMm: spec.faceWidthMm,
    }
  );
}

function toReview(
  request: QuoteRequest,
  catalog: ShownCatalog,
  links: AssetLinks,
): QuoteReview {
  const { ring, approvedVariantId, reviewedAt, note } = request;
  const design = toDesignParts(ring, catalog, links);
  for (const engraving of design.engravings ?? []) {
    delete engraving.engravingSourceId;
  }
  return {
    requestId: request.id,
    designId: request.designId,
    versionNo: request.versionNo,
    stage: stageOf(request),
    customer: request.customer,
    design,
    quantity: request.quantity,
    customerNote: request.customerNote,
    technicalSpec: request.technicalSpec,
    approvedBlank:
      approvedVariantId === undefined
        ? undefined
        : {
            ringVariantId: approvedVariantId,
            ring: toDesignRing(approvedVariantId, catalog, links),
          },
    reviewNote: reviewedAt ? note : undefined,
    returnReason: reviewedAt ? undefined : note,
    reviewedBy: request.reviewedBy,
    reviewedAt: reviewedAt?.toISOString(),
    createdAt: request.createdAt.toISOString(),
  };
}

function toQuote(quote: SentQuote, now: Date): Quote {
  return {
    quoteId: quote.id,
    quoteCode: quote.code,
    status: quoteStatusAt(quote.status, quote.validUntil, now),
    priceVnd: quote.priceVnd.toString(),
    lines: [...quote.lines],
    managerNote: quote.managerNote,
    expectedCompletionDate: quote.expectedCompletionDate,
    validUntil: quote.validUntil.toISOString(),
    createdAt: quote.createdAt.toISOString(),
    respondedAt: quote.respondedAt?.toISOString(),
  };
}
