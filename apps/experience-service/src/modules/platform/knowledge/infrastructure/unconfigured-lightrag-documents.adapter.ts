import {
  LightragRequestError,
  type IndexDocumentResult,
  type LightragDocumentsPort,
} from '../application/lightrag-documents.port';

/**
 * Used when EXPERIENCE_LIGHTRAG_* is not set. Every job fails as retryable, so a document
 * stays recoverable (re-index) once the service is configured.
 */
export class UnconfiguredLightragDocumentsAdapter implements LightragDocumentsPort {
  indexDocument(): Promise<IndexDocumentResult> {
    return Promise.reject(
      new LightragRequestError('LIGHTRAG_UNAVAILABLE', true),
    );
  }

  removeDocument(): Promise<void> {
    return Promise.reject(
      new LightragRequestError('LIGHTRAG_UNAVAILABLE', true),
    );
  }
}
