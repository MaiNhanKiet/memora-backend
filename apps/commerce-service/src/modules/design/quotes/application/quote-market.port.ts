import type { PriceBook } from '../../../shared/price-book/price-book';
import type { AvailableStock } from '../../../shared/stock-levels/available-stock';

export const QUOTE_MARKET = Symbol('QUOTE_MARKET');

export interface QuoteMarketQuery {
  /** The moment the prices must be in effect. */
  readonly at: Date;
  readonly materialId?: string;
  readonly blankId?: string;
  readonly gemstoneIds: readonly string[];
  readonly engravingTypes: readonly string[];
}

/** The prices and the stock one quote is made from. */
export interface QuoteMarketReader {
  read(query: QuoteMarketQuery): Promise<{
    readonly prices: PriceBook;
    readonly stock: AvailableStock;
  }>;
}
