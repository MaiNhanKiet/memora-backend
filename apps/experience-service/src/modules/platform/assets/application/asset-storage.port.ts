export const ASSET_STORAGE = Symbol('ASSET_STORAGE');

export interface PresignedLink {
  /** A credential until it expires: never log it. */
  readonly url: string;
  readonly expiresAt: Date;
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
  ): Promise<PresignedLink>;
  exists(key: string): Promise<boolean>;
}
