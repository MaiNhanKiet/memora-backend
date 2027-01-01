import type { AssetType } from '@app/contracts';

export const SOURCE_FILES = Symbol('SOURCE_FILES');

export interface UploadedFile {
  readonly assetType: AssetType;
  readonly uploadedByUserId?: string;
  /** The upload was finished. */
  readonly isStored: boolean;
}

/**
 * The files Experience keeps. Every call but `discard` answers 503 `ASSET_STORAGE_UNAVAILABLE` when
 * it cannot be sure. Never call them inside a transaction.
 */
export interface SourceFiles {
  find(assetId: string): Promise<UploadedFile | undefined>;
  /** Of the account that uploaded it. */
  read(userId: string, assetId: string): Promise<Buffer>;
  /** Keeps a canonical recording as a private file of this account, and answers its asset id. */
  storeRecording(userId: string, file: Buffer): Promise<string>;
  delete(assetIds: readonly string[]): Promise<void>;
  /** For a file nothing points at: not waited for, and a failure is only logged. */
  discard(assetId: string): void;
}
