import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  KNOWLEDGE_FAILURE_REASONS,
  type KnowledgeFailureReason,
} from '@app/contracts';
import { indexedTitle } from '../domain/indexed-title';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentRepository,
  type StoredDocument,
} from './knowledge-document.repository';
import {
  LIGHTRAG_DOCUMENTS_PORT,
  LightragRequestError,
  type LightragDocumentsPort,
} from './lightrag-documents.port';

/**
 * Brings the index to what the row of a document says: a PROCESSING document goes in, an INACTIVE or
 * FAILED one comes out. The row alone decides, so a job that comes twice or late does no harm.
 *
 * Every attempt has an id of its own in the index. Nothing of an earlier attempt can then be taken for
 * this one, and an answer from an old attempt is recognised (PLA-07).
 */
@Injectable()
export class UpdateKnowledgeIndexUseCase {
  private readonly logger = new Logger(UpdateKnowledgeIndexUseCase.name);

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    @Inject(LIGHTRAG_DOCUMENTS_PORT)
    private readonly lightrag: LightragDocumentsPort,
  ) {}

  /**
   * Throws only when the same job should come again later. A removal that fails does not: the sweep
   * brings it back, and no waiting job then stands in the way of a new activation.
   */
  async run(documentId: string, isLastTry: boolean): Promise<void> {
    for (;;) {
      const document = await this.documents.find(documentId);
      if (document?.status === 'PROCESSING') {
        if (await this.putIn(document, isLastTry)) return;
      } else if (document?.lightragDocId && document.status !== 'ACTIVE') {
        if (!(await this.takeOut(document.id, document.lightragDocId))) return;
      } else {
        return;
      }
    }
  }

  /** False: it failed for good, and what the index has of it must go. */
  private async putIn(
    document: StoredDocument,
    isLastTry: boolean,
  ): Promise<boolean> {
    const { id, title, file } = document;
    let inIndex = document.lightragDocId;
    try {
      if (inIndex) await this.lightrag.removeDocument(inIndex);
      const next = `${id}-${randomBytes(4).toString('hex')}`;
      if (!(await this.documents.claim(id, inIndex, next))) return true;
      inIndex = next;
      await this.lightrag.indexDocument({
        docId: next,
        sourceKey: file.storageKey,
        contentType: file.mimeType,
        title: indexedTitle(title, next),
      });
      if (!(await this.documents.finish(id, next))) {
        // Another worker took over with an id of its own.
        await this.lightrag.removeDocument(next);
      }
      return true;
    } catch (error: unknown) {
      const { code, retryable } = readFailure(error);
      this.logger.warn(`Document ${id} was not indexed: ${code}`);
      // Only the code: the queue keeps the message of an error.
      if (retryable && !isLastTry) throw new LightragRequestError(code, true);
      return !(await this.documents.fail(id, inIndex, toReason(code)));
    }
  }

  private async takeOut(id: string, lightragDocId: string): Promise<boolean> {
    try {
      await this.lightrag.removeDocument(lightragDocId);
    } catch (error: unknown) {
      this.logger.warn(
        `Document ${id} is still in the index: ${readFailure(error).code}`,
      );
      return false;
    }
    // Changes nothing when it was activated meanwhile; the next round then puts it in again.
    await this.documents.forget(id, lightragDocId);
    return true;
  }
}

function readFailure(error: unknown): { code: string; retryable: boolean } {
  if (error instanceof LightragRequestError) return error;
  return {
    code: error instanceof Error ? error.name : 'unknown',
    retryable: true,
  };
}

function toReason(code: string): KnowledgeFailureReason {
  return (
    KNOWLEDGE_FAILURE_REASONS.find((reason) => reason === code) ??
    'INDEXING_FAILED'
  );
}
