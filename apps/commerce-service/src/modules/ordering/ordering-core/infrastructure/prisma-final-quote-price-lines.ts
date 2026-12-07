import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { estimatePriceInTransaction } from '../../../pricing/pricing-core/infrastructure/prisma-pricing.repository';
import { findActiveCertifiedGemstonePriceVersions } from '../../../shared/pricing/infrastructure/active-prices';

export type FinalQuoteLineInput = {
  ringItemId?: string;
  componentType: string;
  description?: string;
  quantity?: number;
  unitAmount: number;
  lineAmount: number;
  priceSourceType?: string;
};

export type FinalQuoteLine =
  Prisma.quote_itemsUncheckedCreateWithoutQuotesInput & {
    line_amount: Prisma.Decimal;
  };

interface RingForQuote {
  readonly id: string;
  readonly version: {
    readonly templateVariantId: string;
    readonly targetSize: number;
    readonly personalizationPackage: string;
    readonly gemstones: readonly {
      readonly gemstone_option_id: string;
      readonly certified_gemstone_id: string | null;
      readonly gemstone_options: { readonly certified_required: boolean };
    }[];
  } | null;
}

type ExpectedLine = {
  ringItemId: string;
  componentType: string;
  unitAmount: Prisma.Decimal;
  priceVersionId?: string;
  pricingRuleId?: string;
  certifiedGemstoneId?: string;
};

export function quoteAmount(value: number | Prisma.Decimal): Prisma.Decimal {
  const amount = new Prisma.Decimal(value);
  if (!amount.isFinite()) {
    throw new BadRequestException('Final quote amounts must be finite');
  }
  return amount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

async function collectExpectedCatalogLines(
  tx: Prisma.TransactionClient,
  rings: readonly RingForQuote[],
  at: Date,
): Promise<ExpectedLine[]> {
  const expected: ExpectedLine[] = [];
  for (const ring of rings) {
    const version = ring.version;
    if (!version)
      throw new ConflictException('The ring item has no priceable version');
    const certifiedIds: string[] = [];
    const gemstoneOptionIds: string[] = [];
    for (const selection of version.gemstones) {
      if (selection.certified_gemstone_id) {
        certifiedIds.push(selection.certified_gemstone_id);
      } else if (selection.gemstone_options.certified_required) {
        throw new ConflictException(
          'A certified gemstone is missing from the ring version',
        );
      } else {
        gemstoneOptionIds.push(selection.gemstone_option_id);
      }
    }
    const pricing = await estimatePriceInTransaction(
      tx,
      {
        templateVariantId: version.templateVariantId,
        targetSize: version.targetSize,
        personalizationPackage: version.personalizationPackage,
        gemstoneOptionIds,
      },
      at,
      { allowInactiveTemplate: true },
    );
    expected.push({
      ringItemId: ring.id,
      componentType: 'RING_BLANK',
      unitAmount: quoteAmount(pricing.estimate.breakdown.baseBlankPrice),
      priceVersionId: pricing.blankPriceVersionId,
    });
    for (const gem of pricing.gemstones) {
      expected.push({
        ringItemId: ring.id,
        componentType: 'GEMSTONE',
        unitAmount: quoteAmount(gem.price),
        priceVersionId: gem.priceVersionId,
      });
    }
    const certifiedPrices = await findActiveCertifiedGemstonePriceVersions(
      tx,
      certifiedIds,
      at,
    );
    for (const certifiedGemstoneId of certifiedIds) {
      const price = certifiedPrices.find(
        ({ price_items }) =>
          price_items.certified_gemstone_id === certifiedGemstoneId,
      );
      if (!price)
        throw new ConflictException(
          'A selected certified gemstone has no active VND price',
        );
      expected.push({
        ringItemId: ring.id,
        componentType: 'GEMSTONE',
        unitAmount: quoteAmount(price.amount),
        priceVersionId: price.id,
        certifiedGemstoneId,
      });
    }
    if (pricing.resizeRuleId) {
      expected.push({
        ringItemId: ring.id,
        componentType: 'RESIZE',
        unitAmount: quoteAmount(pricing.estimate.breakdown.resizeFee),
        pricingRuleId: pricing.resizeRuleId,
      });
    }
    if (pricing.personalizationPriceVersionId) {
      expected.push({
        ringItemId: ring.id,
        componentType: 'PERSONALIZATION',
        unitAmount: quoteAmount(pricing.estimate.breakdown.personalizationFee),
        priceVersionId: pricing.personalizationPriceVersionId,
      });
    }
  }
  return expected;
}

/**
 * The catalog lines the current prices dictate for these ring versions, in the shape a Manager
 * would submit. The All-NONE checkout uses them so the system issues exactly the lines that
 * {@link verifyFinalQuoteCatalogLines} accepts.
 */
export async function generateFinalQuoteCatalogInput(
  tx: Prisma.TransactionClient,
  rings: readonly RingForQuote[],
  at: Date,
): Promise<FinalQuoteLineInput[]> {
  const expected = await collectExpectedCatalogLines(tx, rings, at);
  return expected.map((line) => ({
    ringItemId: line.ringItemId,
    componentType: line.componentType,
    quantity: 1,
    unitAmount: line.unitAmount.toNumber(),
    lineAmount: line.unitAmount.toNumber(),
  }));
}

export async function verifyFinalQuoteCatalogLines(
  tx: Prisma.TransactionClient,
  input: readonly FinalQuoteLineInput[],
  rings: readonly RingForQuote[],
  versions: Record<string, string>,
  at: Date,
): Promise<FinalQuoteLine[]> {
  const expected = await collectExpectedCatalogLines(tx, rings, at);
  const remaining = new Set(expected);
  const verified = input.map((line): FinalQuoteLine => {
    const ringItemId =
      line.ringItemId?.toLowerCase() ??
      (rings.length === 1 ? rings[0].id : undefined);
    if (!ringItemId || !Object.hasOwn(versions, ringItemId)) {
      throw new BadRequestException(
        'Each final quote line must refer to a ring item in this order',
      );
    }
    const componentType = line.componentType.trim().toUpperCase();
    const unitAmount = quoteAmount(line.unitAmount);
    const quantity = line.quantity ?? 1;
    const amount = quoteAmount(line.lineAmount);
    const candidates = expected.filter(
      (candidate) =>
        remaining.has(candidate) &&
        candidate.ringItemId === ringItemId &&
        candidate.componentType === componentType &&
        candidate.unitAmount.equals(unitAmount),
    );
    const matches = candidates.find(
      (candidate) =>
        Number.isSafeInteger(quantity) &&
        quantity > 0 &&
        candidates.filter(
          (other) =>
            other.priceVersionId === candidate.priceVersionId &&
            other.pricingRuleId === candidate.pricingRuleId &&
            other.certifiedGemstoneId === candidate.certifiedGemstoneId,
        ).length >= quantity,
    );
    if (!matches || !amount.equals(unitAmount.mul(quantity))) {
      throw new ConflictException(
        `Final quote line ${componentType} does not match the current pricing for ring ${ringItemId}`,
      );
    }
    for (const candidate of candidates
      .filter(
        (other) =>
          other.priceVersionId === matches.priceVersionId &&
          other.pricingRuleId === matches.pricingRuleId &&
          other.certifiedGemstoneId === matches.certifiedGemstoneId,
      )
      .slice(0, quantity)) {
      remaining.delete(candidate);
    }
    return {
      ring_item_id: ringItemId,
      component_type: componentType,
      description: line.description ?? null,
      quantity,
      unit_amount: matches.unitAmount,
      line_amount: amount,
      price_source_type: matches.pricingRuleId
        ? 'PRICING_RULE'
        : 'PRICE_VERSION',
      price_version_id: matches.priceVersionId,
      pricing_rule_id: matches.pricingRuleId,
      metadata_json: {
        finalQuoteRingItemVersions: versions,
        ...(matches.certifiedGemstoneId && {
          certifiedGemstoneId: matches.certifiedGemstoneId,
        }),
      },
    };
  });
  if (remaining.size > 0) {
    throw new ConflictException(
      'Final quote is missing one or more required catalog price lines',
    );
  }
  return verified;
}
