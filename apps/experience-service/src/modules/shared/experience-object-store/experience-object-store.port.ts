/**
 * DATA-01 (WP-C3): the private Experience bucket (EXPERIENCE_OBJECT_STORAGE_*, the memory media
 * bucket) for server-side reads, writes and listing. Callers pass object keys only; a URL exists
 * only through `presignDownload` and is a credential: never log it.
 */
export interface ExperienceObjectStorePort {
  /** False when EXPERIENCE_OBJECT_STORAGE_* is not configured: every call rejects. */
  readonly available: boolean;
  putObject(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** Undefined when the key is missing; rejects with `ObjectTooLargeError` above `maxBytes`. */
  getObject(key: string, maxBytes: number): Promise<Uint8Array | undefined>;
  /** Every key under `prefix`, all pages. */
  listObjectKeys(prefix: string): Promise<string[]>;
  /** Idempotent: deleting a missing key is not an error. */
  deleteObject(key: string): Promise<void>;
  /** Presigned GET that downloads the object as `fileName`. At most 7 days (SigV4 limit). */
  presignDownload(
    key: string,
    expiresInSeconds: number,
    fileName: string,
  ): Promise<string>;
}

export class ObjectTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super('Object is larger than the allowed size');
    this.name = 'ObjectTooLargeError';
  }
}

export const EXPERIENCE_OBJECT_STORE = Symbol('EXPERIENCE_OBJECT_STORE');
