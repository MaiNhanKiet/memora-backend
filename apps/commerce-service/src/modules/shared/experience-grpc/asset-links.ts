import type { CatalogAssetLink } from '@app/contracts';

/** Collects the links of one answer, so their addresses are asked in one call. */
export class AssetLinks {
  readonly all: CatalogAssetLink[] = [];

  to(assetId: string): CatalogAssetLink {
    const link: CatalogAssetLink = { assetId };
    this.all.push(link);
    return link;
  }
}
