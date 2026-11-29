/**
 * Private S3-compatible storage (Garage, bucket `memora-knowledge`). Callers pass object keys
 * only; URLs exist only through the presign methods and are credentials: never log them.
 */
export interface PresignedUrl {
  readonly url: string;
  readonly expiresAt: Date;
}

export interface PresignPutOptions {
  readonly expiresInSeconds: number;
  /** Signed: the upload must send exactly this Content-Type. */
  readonly contentType: string;
  /** Signed: the upload must send exactly this Content-Length. */
  readonly contentLength: number;
}

export interface PresignGetOptions {
  readonly expiresInSeconds: number;
  readonly contentType: string;
}

export interface ObjectHead {
  readonly sizeBytes: number;
  readonly contentType: string | undefined;
}

/** Thrown by `getObject` when the object is larger than the caller allows. */
export class ObjectTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super('Object is larger than the allowed size');
    this.name = 'ObjectTooLargeError';
  }
}

export interface KnowledgeObjectStoragePort {
  presignPut(key: string, options: PresignPutOptions): Promise<PresignedUrl>;
  presignGet(key: string, options: PresignGetOptions): Promise<PresignedUrl>;
  /** Undefined when the key is missing. */
  headObject(key: string): Promise<ObjectHead | undefined>;
  /** Undefined when missing; rejects with `ObjectTooLargeError` above `maxBytes`. */
  getObject(key: string, maxBytes: number): Promise<Uint8Array | undefined>;
  /** Idempotent: deleting a missing key is not an error. */
  deleteObject(key: string): Promise<void>;
}

export const KNOWLEDGE_OBJECT_STORAGE_PORT = Symbol(
  'KNOWLEDGE_OBJECT_STORAGE_PORT',
);
