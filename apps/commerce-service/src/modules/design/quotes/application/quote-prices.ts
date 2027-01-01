import { Inject, Injectable } from '@nestjs/common';
import type { ErrorReason } from '@app/common';
import { MAX_PRICE_VND, QUOTE_REASONS } from '@app/contracts';
import {
  neededStock,
  stockIssues,
} from '../../../shared/cart-rings/stock-issues';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import {
  priceCustomRing,
  type PricedCustomRing,
} from '../../../shared/price-book/custom-estimate';
import { vietnamDayEnd } from '../../../shared/vietnam-day';
import {
  STUDIO_CATALOG,
  type StudioCatalogReader,
} from '../../shared/application/studio-catalog.port';
import { toCustomRing } from '../../shared/application/to-custom-ring';
import type { QuoteRequest } from '../domain/quote-request';
import { refusal } from './quote-errors';
import { QUOTE_MARKET, type QuoteMarketReader } from './quote-market.port';

export interface QuotePrice extends PricedCustomRing {
  readonly validUntil: Date;
  /** Why it cannot be sent. */
  readonly issues: readonly ErrorReason[];
}

/** The price of an approved request at this moment, for a Manager and for a renewal. */
@Injectable()
export class QuotePrices {
  constructor(
    @Inject(STUDIO_CATALOG) private readonly catalog: StudioCatalogReader,
    @Inject(QUOTE_MARKET) private readonly market: QuoteMarketReader,
    private readonly settings: PlatformSettings,
  ) {}

  async price(
    { ring, technicalSpec, approvedVariantId: blankId }: QuoteRequest,
    {
      laborVnd,
      validDays: chosenDays,
    }: {
      readonly laborVnd: bigint;
      /** Absent: the setting. */
      readonly validDays?: number;
    },
    at: Date,
  ): Promise<QuotePrice> {
    if (!technicalSpec) throw refusal(QUOTE_REASONS.NOT_APPROVED);
    const [catalog, validDays] = await Promise.all([
      this.catalog.read('', [{ ...ring, engravings: [] }]),
      chosenDays ?? this.settings.get('quote_valid_days'),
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
      { weightG: String(technicalSpec.weightG), labor: laborVnd },
      prices,
    );
    // The price is for one ring, so the stock is asked for one: how many comes with the order.
    const use = { blankId, stones: ring.stones, quantity: 1 };
    return {
      ...priced,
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
