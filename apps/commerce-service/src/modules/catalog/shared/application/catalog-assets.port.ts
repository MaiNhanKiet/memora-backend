import { HttpStatus } from '@nestjs/common';
import { ReasonedException, type ErrorReason } from '@app/common';
import {
  CATALOG_REASONS,
  type CatalogAssetLink,
  type GlbProblem,
} from '@app/contracts';

export const CATALOG_ASSETS = Symbol('CATALOG_ASSETS');

export interface AssetUse {
  readonly assetId: string;
  readonly type: 'IMAGE' | 'MODEL_3D';
  /** Path in the request body. */
  readonly field: string;
}

export type GlbNodes =
  | { readonly nodeNames: ReadonlySet<string>; readonly problem?: undefined }
  | { readonly problem: GlbProblem | 'MISSING' };

/**
 * The files of Experience. Reads of the catalog never fail because of it; the two checks answer
 * 503 `ASSET_CHECK_UNAVAILABLE` when it is down. Never call it inside a transaction.
 */
export interface CatalogAssets {
  /** Sets `url` on the links of public files. Without an answer they stay as they are. */
  attachUrls(links: readonly CatalogAssetLink[]): Promise<void>;
  /** Those whose file is missing, private, deleted, not uploaded or of another type. */
  findUnusable(uses: readonly AssetUse[]): Promise<AssetUse[]>;
  /** The nodes of each GLB, by asset id. */
  readGlbs(assetIds: Iterable<string>): Promise<ReadonlyMap<string, GlbNodes>>;
}

export async function requireUsable(
  assets: CatalogAssets,
  uses: readonly AssetUse[],
): Promise<void> {
  const unusable = await assets.findUnusable(uses);
  if (unusable.length === 0) return;
  throw new ReasonedException(
    HttpStatus.PRECONDITION_FAILED,
    CATALOG_REASONS.ASSET_NOT_USABLE,
    unusable.map(assetIssue),
  );
}

export function assetIssue({ type, field }: AssetUse): ErrorReason {
  return {
    code: CATALOG_REASONS.ASSET_NOT_USABLE,
    message: `${field}: cần một ${type === 'IMAGE' ? 'ảnh' : 'tệp GLB'} công khai đã tải lên xong`,
    field,
  };
}

/** Collects the links of one answer, so their addresses are asked in one call. */
export class AssetLinks {
  readonly all: CatalogAssetLink[] = [];

  to(assetId: string): CatalogAssetLink {
    const link: CatalogAssetLink = { assetId };
    this.all.push(link);
    return link;
  }
}
