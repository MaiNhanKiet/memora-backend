import type { Prisma } from '../../../../generated/prisma/client';
import type { V3Client } from '../v3-client';
import { materialAmount } from './material-amount';

export interface PriceInEffect {
  priceVersionId: string;
  amountVnd: bigint;
}

export interface PriceBookQuery {
  /** The moment the prices must be in effect. */
  at: Date;
  materialIds?: readonly string[];
  templateIds?: readonly string[];
  variantIds?: readonly string[];
  gemstoneIds?: readonly string[];
  engravingTypes?: readonly string[];
}

export interface BlankToPrice {
  variantId: string;
  templateId: string;
  materialId: string;
  standardWeightG: Prisma.Decimal | string;
}

type PriceTarget =
  | 'material_id'
  | 'ring_template_id'
  | 'ring_variant_id'
  | 'gemstone_id'
  | 'engraving_type';

/**
 * The prices in effect at one moment, read in one query. A missing price is
 * `null`, never 0 (PRI-17): the caller decides whether that blocks or hides.
 */
export class PriceBook {
  private constructor(
    private readonly prices: ReadonlyMap<string, PriceInEffect>,
  ) {}

  static async load(
    client: V3Client,
    query: PriceBookQuery,
  ): Promise<PriceBook> {
    const targets: Prisma.price_itemsWhereInput[] = [];
    const add = (target: PriceTarget, ids: readonly string[] = []) => {
      if (ids.length > 0) targets.push({ [target]: { in: [...new Set(ids)] } });
    };
    add('material_id', query.materialIds);
    add('ring_template_id', query.templateIds);
    add('ring_variant_id', query.variantIds);
    add('gemstone_id', query.gemstoneIds);
    add('engraving_type', query.engravingTypes);
    if (targets.length === 0) return new PriceBook(new Map());

    const versions = await client.price_versions.findMany({
      where: {
        effective_from: { lte: query.at },
        OR: [{ effective_to: null }, { effective_to: { gt: query.at } }],
        price_items: { is_active: true, OR: targets },
      },
      select: {
        id: true,
        amount_vnd: true,
        price_items: {
          select: {
            material_id: true,
            ring_template_id: true,
            ring_variant_id: true,
            gemstone_id: true,
            engraving_type: true,
          },
        },
      },
    });
    const prices = new Map<string, PriceInEffect>();
    for (const version of versions) {
      for (const [target, id] of Object.entries(version.price_items)) {
        if (id === null) continue;
        prices.set(`${target}:${id}`, {
          priceVersionId: version.id,
          amountVnd: version.amount_vnd,
        });
      }
    }
    return new PriceBook(prices);
  }

  materialPerGram(materialId: string): PriceInEffect | null {
    return this.find('material_id', materialId);
  }

  /** The fee of the variant when it has one in effect, else of the template (PRI-06). */
  labor(
    variantId: string,
    templateId: string,
  ): (PriceInEffect & { source: 'VARIANT' | 'TEMPLATE' }) | null {
    const own = this.find('ring_variant_id', variantId);
    if (own) return { ...own, source: 'VARIANT' };
    const shared = this.find('ring_template_id', templateId);
    return shared ? { ...shared, source: 'TEMPLATE' } : null;
  }

  gemstone(gemstoneId: string): PriceInEffect | null {
    return this.find('gemstone_id', gemstoneId);
  }

  engraving(engravingType: string): PriceInEffect | null {
    return this.find('engraving_type', engravingType);
  }

  /** Material plus labor of one blank, or `null` when either has no price. */
  blankPrice(blank: BlankToPrice): bigint | null {
    const material = this.materialPerGram(blank.materialId);
    const labor = this.labor(blank.variantId, blank.templateId);
    if (!material || !labor) return null;
    return (
      materialAmount(blank.standardWeightG, material.amountVnd) +
      labor.amountVnd
    );
  }

  private find(target: PriceTarget, id: string): PriceInEffect | null {
    return this.prices.get(`${target}:${id}`) ?? null;
  }
}
