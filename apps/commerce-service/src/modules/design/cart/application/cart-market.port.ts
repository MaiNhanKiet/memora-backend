import type { CatalogAssetLink } from '@app/contracts';
import type { CartLine } from '../domain/cart-line';
import type { CartMarket } from '../domain/check-lines';

export const CART_MARKET = Symbol('CART_MARKET');

/** What a cart shows besides what it is checked against. */
export interface CartCatalog extends CartMarket {
  /** The first picture of each template that has one, by template id. */
  readonly covers: ReadonlyMap<string, string>;
}

export interface CartMarketReader {
  read(ownerId: string, lines: readonly CartLine[]): Promise<CartCatalog>;
  /** Sets `url` on the links. Without an answer they stay as they are. */
  attachUrls(links: readonly CatalogAssetLink[]): Promise<void>;
}
