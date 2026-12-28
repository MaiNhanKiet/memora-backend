import type { CatalogAssetLink, CatalogGemstone } from '@app/contracts';

export const GEMSTONE_REPOSITORY = Symbol('GEMSTONE_REPOSITORY');

export interface GemstoneQuery {
  readonly gemstoneType: string | undefined;
  readonly shape: string | undefined;
  readonly color: string | undefined;
  /** SKU or name. */
  readonly search: string | undefined;
  readonly skip: number;
  readonly take: number;
}

export interface NewGemstone extends Pick<
  CatalogGemstone,
  | 'sku'
  | 'name'
  | 'gemstoneType'
  | 'origin'
  | 'shape'
  | 'lengthMm'
  | 'widthMm'
  | 'heightMm'
  | 'color'
> {
  readonly glbAssetId: string | undefined;
}

export interface GemstoneChanges {
  readonly name: string | undefined;
  /** `null`: remove it. */
  readonly glbAssetId: string | null | undefined;
  readonly isActive: boolean | undefined;
}

/** `links` are the links inside the answer, still without an address. */
export interface GemstoneView {
  readonly gemstone: CatalogGemstone;
  readonly links: CatalogAssetLink[];
}

/** Writes throw the errors of `catalog-errors.ts`. */
export interface GemstoneRepository {
  /** For a customer: active SKUs of an active type. */
  list(
    query: GemstoneQuery,
    audience: 'PUBLIC' | 'ADMIN',
  ): Promise<{
    items: CatalogGemstone[];
    total: number;
    links: CatalogAssetLink[];
  }>;
  typeExists(code: string): Promise<boolean>;
  create(gemstone: NewGemstone): Promise<GemstoneView>;
  update(
    id: string,
    expected: Date | undefined,
    changes: GemstoneChanges,
  ): Promise<GemstoneView>;
}
