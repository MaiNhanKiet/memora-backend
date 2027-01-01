import type {
  PriceBook,
  PriceBookQuery,
} from '../../../shared/price-book/price-book';
import type { RingConfiguration } from '../../../shared/ring-configuration';

export const RING_PRICE_SOURCE = Symbol('RING_PRICE_SOURCE');

export interface RingPriceSource {
  configuration(
    ringVariantId: string,
    gemstoneIds: readonly string[],
  ): Promise<RingConfiguration>;
  prices(query: PriceBookQuery): Promise<PriceBook>;
}
