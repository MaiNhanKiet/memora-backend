import { toSafeInt64 } from '@app/common';
import type {
  Quote,
  QuotePreview,
  QuotePricing,
  QuoteReview,
  QuoteVersion,
  SentQuote,
} from '@app/contracts';
import { toIssueDto } from '../../../catalog/shared/mappers/catalog-http.mapper';
import { toPriceEstimateLineDto } from '../../../pricing/estimates/mappers/price-estimate-http.mapper';
import {
  toCustomRingEstimateDto,
  toQuotedDesignDto,
  toRingDto,
} from '../../designs/mappers/designs-http.mapper';
import type { QuoteDraftBodyDto } from '../dto/quotes.request.dto';
import type {
  AdminQuoteDto,
  AdminQuoteRequestDto,
  QuoteDto,
  QuotePreviewDto,
  QuoteVersionDto,
} from '../dto/quotes.response.dto';

export function toQuoteVersionDto(version: QuoteVersion): QuoteVersionDto {
  const { approvedMeasures: measures } = version;
  return {
    requestId: version.requestId,
    designId: version.designId,
    versionNo: version.versionNo,
    stage: version.stage,
    design: toQuotedDesignDto(version.design),
    estimate: version.estimate
      ? toCustomRingEstimateDto(version.estimate)
      : null,
    customerNote: version.customerNote ?? null,
    reviewNote: version.reviewNote ?? null,
    quotes: (version.quotes ?? []).map(toQuoteDto),
    createdAt: version.createdAt,
    respondBy: version.respondBy ?? null,
    approvedMeasures: measures
      ? {
          bandWidthMm: measures.bandWidthMm,
          bandThicknessMm: measures.bandThicknessMm,
          faceWidthMm: measures.faceWidthMm ?? null,
        }
      : null,
  };
}

export function toReviewDto(review: QuoteReview): AdminQuoteRequestDto {
  const { technicalSpec: spec, approvedBlank: blank } = review;
  return {
    requestId: review.requestId,
    designId: review.designId,
    versionNo: review.versionNo,
    stage: review.stage,
    customer: toPerson(review.customer),
    design: toQuotedDesignDto(review.design),
    quantity: review.quantity,
    customerNote: review.customerNote ?? null,
    technicalSpec: spec
      ? {
          weightG: spec.weightG,
          bandWidthMm: spec.bandWidthMm,
          bandThicknessMm: spec.bandThicknessMm,
          faceWidthMm: spec.faceWidthMm ?? null,
          craftDays: spec.craftDays ?? null,
        }
      : null,
    approvedBlank: blank
      ? {
          ringVariantId: blank.ringVariantId,
          ring: blank.ring ? toRingDto(blank.ring) : null,
        }
      : null,
    reviewNote: review.reviewNote ?? null,
    returnReason: review.returnReason ?? null,
    reviewedBy: review.reviewedBy ? toPerson(review.reviewedBy) : null,
    reviewedAt: review.reviewedAt ?? null,
    createdAt: review.createdAt,
    respondBy: review.respondBy ?? null,
  };
}

export function toPricingDto(pricing: QuotePricing): AdminQuoteRequestDto {
  return {
    ...toReviewDto(pricing.review),
    estimate: pricing.estimate
      ? toCustomRingEstimateDto(pricing.estimate)
      : null,
    quotes: (pricing.quotes ?? []).map(toAdminQuoteDto),
    defaultValidDays: pricing.defaultValidDays ?? undefined,
    renewal: pricing.renewal
      ? {
          // Zero is not sent over gRPC.
          laborVnd: toSafeInt64(pricing.renewal.laborVnd ?? '0'),
          expectedCompletionDate: pricing.renewal.expectedCompletionDate,
        }
      : null,
  };
}

export function toQuotePreviewDto(preview: QuotePreview): QuotePreviewDto {
  return {
    lines: (preview.lines ?? []).map(toPriceEstimateLineDto),
    totalVnd: preview.totalVnd ? toSafeInt64(preview.totalVnd) : null,
    issues: (preview.issues ?? []).map(toIssueDto),
    validUntil: preview.validUntil,
    pricedAt: preview.pricedAt,
  };
}

export function toDraftFields(body: QuoteDraftBodyDto) {
  const { workshopQuote: workshop } = body;
  return {
    laborVnd: body.laborVnd.toString(),
    expectedCompletionDate: body.expectedCompletionDate,
    managerNote: body.managerNote ?? undefined,
    workshopQuote: workshop
      ? {
          supplierName: workshop.supplierName,
          blankCostVnd: workshop.blankCostVnd.toString(),
          leadTimeDays: workshop.leadTimeDays,
        }
      : undefined,
    validDays: body.validDays ?? undefined,
  };
}

function toQuoteDto(quote: Quote): QuoteDto {
  return {
    quoteId: quote.quoteId,
    quoteCode: quote.quoteCode,
    status: quote.status,
    priceVnd: toSafeInt64(quote.priceVnd),
    lines: (quote.lines ?? []).map(toPriceEstimateLineDto),
    managerNote: quote.managerNote ?? null,
    expectedCompletionDate: quote.expectedCompletionDate,
    validUntil: quote.validUntil,
    createdAt: quote.createdAt,
    respondedAt: quote.respondedAt ?? null,
  };
}

function toAdminQuoteDto(sent: SentQuote): AdminQuoteDto {
  const {
    quote,
    workshopQuote: workshop,
    reason,
    createdBy,
    isAutomatic,
  } = sent;
  return {
    ...toQuoteDto(quote),
    workshopQuote: workshop
      ? {
          supplierName: workshop.supplierName,
          // Zero is not sent over gRPC.
          blankCostVnd: toSafeInt64(workshop.blankCostVnd ?? '0'),
          leadTimeDays: workshop.leadTimeDays,
        }
      : null,
    reason: reason ?? null,
    createdBy: toPerson(createdBy),
    isAutomatic: isAutomatic ?? false,
  };
}

function toPerson({ userId, fullName }: QuoteReview['customer']) {
  return { userId, fullName };
}
