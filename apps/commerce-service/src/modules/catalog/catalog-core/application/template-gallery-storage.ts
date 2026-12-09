export const TEMPLATE_GALLERY_STORAGE = Symbol('TEMPLATE_GALLERY_STORAGE');

export interface GalleryObjectInfo {
  readonly contentType?: string;
  readonly sizeBytes?: number;
}

/**
 * Outbound port to the bucket that serves CATALOG_CDN_BASE_URL. Not configured
 * (COMMERCE_CATALOG_STORAGE_* missing) means `isConfigured` is false and the
 * gallery use cases answer 503 CATALOG_STORAGE_UNAVAILABLE.
 */
export interface TemplateGalleryStorage {
  readonly isConfigured: boolean;
  /** Presigned PUT bound to the content type and exact byte length. */
  presignUpload(input: {
    key: string;
    contentType: string;
    sizeBytes: number;
    expiresInSeconds: number;
  }): Promise<string>;
  /** HEAD of the object; undefined when it does not exist. */
  headObject(key: string): Promise<GalleryObjectInfo | undefined>;
  /** Bytes `start`..`endInclusive` of the object (HTTP Range); used to read a GLB header and JSON chunk. */
  readRange(
    key: string,
    start: number,
    endInclusive: number,
  ): Promise<Uint8Array>;
}
