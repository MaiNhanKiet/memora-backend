import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  KnowledgeDocument,
  ReindexKnowledgeDocumentRequest,
} from '@app/contracts';
import { canReindex } from '../domain/knowledge-document';
import { knowledgeErrors, KnowledgeReason } from './knowledge.errors';
import { requireDocumentId } from './knowledge.validation';
import { toKnowledgeDocument } from './knowledge-document.mapper';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentRepository,
} from './knowledge-document.repository';
import { KnowledgeJobDispatcher } from './knowledge-job-dispatcher';

/**
 * KNOW-007. Only an ACTIVE document whose indexing FAILED, or (force) one that is INDEXED,
 * is queued again. Anything else, including an index that is still running, is 409.
 */
@Injectable()
export class ReindexKnowledgeDocumentUseCase {
  private readonly logger = new Logger(ReindexKnowledgeDocumentUseCase.name);

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    private readonly dispatcher: KnowledgeJobDispatcher,
  ) {}

  async execute(
    request: ReindexKnowledgeDocumentRequest,
  ): Promise<KnowledgeDocument> {
    requireUserActor(parseVerifiedActor(request.actor));
    const documentId = requireDocumentId(request.documentId);
    const force = request.force === true;
    const existing = await this.documents.findById(documentId);
    if (existing === undefined) {
      throw knowledgeErrors.notFound(KnowledgeReason.DOCUMENT_NOT_FOUND);
    }
    this.dispatcher.assertAvailable();

    const outcome = await this.documents.withKeyLock(
      existing.documentKey,
      async (tx) => {
        const current = await tx.findById(documentId);
        if (current === undefined) {
          throw knowledgeErrors.notFound(KnowledgeReason.DOCUMENT_NOT_FOUND);
        }
        if (!canReindex(current.status, current.ingestionStatus, force)) {
          throw knowledgeErrors.conflict(KnowledgeReason.INVALID_STATE);
        }
        const seq = current.requestSeq + 1;
        const document = await tx.update(current.id, {
          ingestionStatus: 'QUEUED',
          lastIngestionError: null,
          requestSeq: seq,
        });
        return { document, seq };
      },
    );

    await this.dispatcher.dispatch([
      { kind: 'INDEX', documentId, seq: outcome.seq },
    ]);
    this.logger.log(`Knowledge document reindex queued: id=${documentId}`);
    const latest = await this.documents.findById(documentId);
    return toKnowledgeDocument(latest ?? outcome.document);
  }
}
