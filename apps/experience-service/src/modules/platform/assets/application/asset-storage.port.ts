export const ASSET_STORAGE = Symbol('ASSET_STORAGE');

export interface PresignedLink {
  /** A credential until it expires: never log it. */
  readonly url: string;
  readonly expiresAt: Date;
}

export interface StoredRange {
  /** Shorter than asked when the object ends before `end`. */
  readonly bytes: Uint8Array;
  readonly objectSize: number;
}

/** The private Experience bucket. Files travel between the client and the bucket directly. */
export interface AssetStorage {
  /** False: EXPERIENCE_OBJECT_STORAGE_* is not set and every call rejects. */
  readonly available: boolean;
  /** A PUT link that accepts only this type and size. */
  presignUpload(
    key: string,
    file: { readonly mimeType: string; readonly sizeBytes: number },
    expiresInSeconds: number,
  ): Promise<PresignedLink>;
  presignRead(
    key: string,
    file: { readonly mimeType: string; readonly fileName: string },
    expiresInSeconds: number,
    /** Default: now. The same moment gives the same link. */
    signedAt?: Date,
  ): Promise<PresignedLink>;
  /** Bytes `start` to `end`, both included. Undefined: the object does not exist. */
  readRange(
    key: string,
    start: number,
    end: number,
  ): Promise<StoredRange | undefined>;
  exists(key: string): Promise<boolean>;
  /** An object that does not exist is not an error. */
  delete(key: string): Promise<void>;
}
