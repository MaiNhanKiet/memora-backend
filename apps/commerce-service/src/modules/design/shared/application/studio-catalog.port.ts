import type { CatalogAssetLink } from '@app/contracts';
import type { DesignContent } from '../domain/ring-design';
import type { StudioCatalog } from '../domain/review-custom';

export const STUDIO_CATALOG = Symbol('STUDIO_CATALOG');

/** What a design shows besides what it is checked against. */
export interface ShownCatalog extends StudioCatalog {
  /** The first picture of each template that has one, by template id. */
  readonly covers: ReadonlyMap<string, string>;
}

export type CatalogNeeds = Pick<
  DesignContent,
  'ringVariantId' | 'materialId' | 'ringSizeId' | 'stones' | 'engravings'
>;

export interface StudioCatalogReader {
  /**
   * The same number of queries for one design and for a page of them. `customerId`: whose recordings
   * the engravings may use.
   */
  read(
    customerId: string,
    designs: readonly CatalogNeeds[],
  ): Promise<ShownCatalog>;
  /** Sets `url` on the links of public files. Without an answer they stay as they are. */
  attachUrls(links: readonly CatalogAssetLink[]): Promise<void>;
  /** The same for models, private ones included. For their owner and for staff only. */
  attachModelUrls(links: readonly CatalogAssetLink[]): Promise<void>;
}
