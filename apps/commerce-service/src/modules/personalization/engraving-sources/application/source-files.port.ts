import type { AssetType } from '@app/contracts';

export const SOURCE_FILES = Symbol('SOURCE_FILES');

export interface UploadedFile {
  readonly assetType: AssetType;
  readonly uploadedByUserId?: string;
  /** The upload was finished. */
  readonly isStored: boolean;
}

/**
 * The files Experience keeps. Both calls answer 503 `ASSET_STORAGE_UNAVAILABLE` when they cannot be
 * sure. Never call them inside a transaction.
 */
export interface SourceFiles {
  find(assetId: string): Promise<UploadedFile | undefined>;
  delete(assetIds: readonly string[]): Promise<void>;
}
