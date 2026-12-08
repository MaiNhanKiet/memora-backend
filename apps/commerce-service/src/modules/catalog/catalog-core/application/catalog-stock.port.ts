import type { SellableStock } from '../../../shared/sellable-stock/domain/sellable-stock';

export const CATALOG_STOCK = Symbol('CATALOG_STOCK');

/** Customer-facing sellable counts, so catalog reads can flag sold-out choices. */
export interface CatalogStock {
  find(input: {
    variantIds: readonly string[];
    gemstoneOptionIds: readonly string[];
  }): Promise<SellableStock>;
}
