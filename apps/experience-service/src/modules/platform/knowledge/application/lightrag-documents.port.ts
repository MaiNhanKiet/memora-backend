export interface IndexDocumentInput {
  readonly docId: string;
  readonly sourceKey: string;
  readonly contentType: string;
  readonly title: string;
  readonly documentType: string;
}

export interface IndexDocumentResult {
  /** `data.workspace` of the Python response. */
  readonly workspace: string | undefined;
}

/**
 * A failed call to the Python service. `code` is the Python error code (for example
 * DOCUMENT_EMPTY) or one of LIGHTRAG_UNAVAILABLE, LIGHTRAG_TIMEOUT, LIGHTRAG_UNAUTHORIZED,
 * LIGHTRAG_BAD_RESPONSE. It never carries document text. `retryable`: 5xx, 429, timeout and
 * network errors; other 4xx are permanent.
 */
export class LightragRequestError extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean,
  ) {
    super(code);
    this.name = 'LightragRequestError';
  }
}

/** Client of the memora-lightrag documents API (KNOW-INT). */
export interface LightragDocumentsPort {
  indexDocument(input: IndexDocumentInput): Promise<IndexDocumentResult>;
  /** Idempotent: a document the service does not know counts as removed. */
  removeDocument(docId: string): Promise<void>;
}

export const LIGHTRAG_DOCUMENTS_PORT = Symbol('LIGHTRAG_DOCUMENTS_PORT');
