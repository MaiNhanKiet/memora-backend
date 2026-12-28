import type { ErrorReason } from '@app/common';
import { CART_QUOTE_EXPIRED, type PriceEstimateLine } from '@app/contracts';
import type { PriceBook } from '../../../shared/price-book/price-book';
import { priceRing } from '../../../shared/price-book/price-ring';
import type { AvailableStock } from '../../../shared/stock-levels/available-stock';
import { quoteStatusAt } from '../../shared/domain/quote-status';
import {
  Review,
  reviewEngravings,
  reviewPreset,
  type RingCatalog,
} from '../../shared/domain/review';
import {
  neededStock,
  stockIssues,
  type StockUse,
} from '../../shared/domain/stock-issues';
import type { CartLine, CustomLine, PresetLine } from './cart-line';

/** The catalog, prices and stock a cart is checked against, read at one moment. */
export interface CartMarket extends RingCatalog {
  readonly at: Date;
  readonly prices: PriceBook;
  readonly stock: AvailableStock;
}

export interface CheckedLine {
  readonly line: CartLine;
  /** Of one ring, when it can be made and every part has a price. */
  readonly price?: {
    readonly unitVnd: bigint;
    readonly lines: readonly PriceEstimateLine[];
  };
  /** Why the line cannot be ordered now. Empty when it can. */
  readonly issues: readonly ErrorReason[];
}

/** Stock is compared with what all the lines need together, because they are ordered together. */
export function checkLines(
  lines: readonly CartLine[],
  market: CartMarket,
): CheckedLine[] {
  const needed = neededStock(lines.map(stockUse));
  return lines.map((line) => {
    const shortages = stockIssues(stockUse(line), market, needed);
    return line.designType === 'CUSTOM'
      ? checkCustom(line, market, shortages)
      : checkPreset(line, market, shortages);
  });
}

/** Of a Custom ring the blank the Jeweler approved, not the one it was designed from. */
function stockUse(line: CartLine): StockUse {
  const { stones, quantity } = line;
  const blankId =
    line.designType === 'CUSTOM'
      ? line.quote?.approvedVariantId
      : line.ringVariantId;
  return { blankId, stones, quantity };
}

function checkPreset(
  line: PresetLine,
  market: CartMarket,
  shortages: readonly ErrorReason[],
): CheckedLine {
  const variant = market.variants.get(line.ringVariantId);
  const issues = reviewPreset(line, market).all;
  if (issues.length > 0 || !variant) return { line, issues };

  const priced = priceRing(line, variant, market.gemstones, market.prices);
  return {
    line,
    ...(priced.missing.length === 0 && {
      price: { unitVnd: priced.totalVnd, lines: priced.lines },
    }),
    issues: [...priced.missing, ...shortages],
  };
}

/** A Jeweler and a Manager already said that the ring can be made, and for how much. */
function checkCustom(
  line: CustomLine,
  { at, variants, sources }: CartMarket,
  shortages: readonly ErrorReason[],
): CheckedLine {
  const { quote, ringVariantId = '' } = line;
  const review = new Review();
  // The recording may have been deleted since.
  reviewEngravings(line, variants.get(ringVariantId), sources, review);
  const issues = [...review.all, ...shortages];
  if (
    quote &&
    quoteStatusAt(quote.status, quote.validUntil, at) === 'ACCEPTED'
  ) {
    const price = { unitVnd: quote.priceVnd, lines: quote.lines };
    return { line, price, issues };
  }
  const expired = {
    code: CART_QUOTE_EXPIRED,
    message: 'Báo giá của nhẫn này đã hết hạn, hãy gửi lại yêu cầu báo giá',
    field: 'quote',
  };
  return { line, issues: [expired, ...issues] };
}
