import type { AssetType, UploadableAssetType } from '@app/contracts';

export const ASSET_REPOSITORY = Symbol('ASSET_REPOSITORY');

export interface Asset {
  readonly id: string;
  readonly assetType: AssetType;
  readonly storageKey: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly isPrivate: boolean;
  /** Undefined: made by the system. */
  readonly uploadedByUserId?: string;
}

export interface NewAsset extends Asset {
  readonly assetType: UploadableAssetType;
  readonly uploadedByUserId: string;
}

export interface AssetRepository {
  create(asset: NewAsset): Promise<void>;
  /** Undefined also when the file was deleted. */
  find(assetId: string): Promise<Asset | undefined>;
  /** Missing and deleted files are left out. */
  findMany(assetIds: readonly string[]): Promise<Asset[]>;
  markDeleted(assetIds: readonly string[]): Promise<void>;
}
