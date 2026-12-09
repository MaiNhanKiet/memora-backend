export const MEMORY_STORAGE_PORT = Symbol('MEMORY_STORAGE_PORT');

export interface PresignedUploadResult {
  readonly uploadUrl: string;
  readonly expiresAt: Date;
}

export interface MemoryObjectHead {
  /** Content-Type stored with the object; absent when the upload did not set one. */
  readonly contentType?: string;
}

export interface MemoryStoragePort {
  presignUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds?: number,
  ): Promise<PresignedUploadResult>;
  presignGetUrl(key: string, expiresInSeconds?: number): Promise<string>;
  checkObjectExists(key: string): Promise<boolean>;
  /** Metadata of an uploaded object, or undefined when it does not exist. */
  headObject(key: string): Promise<MemoryObjectHead | undefined>;
  deleteObject(key: string): Promise<void>;
  getBucketName(): string;
}
