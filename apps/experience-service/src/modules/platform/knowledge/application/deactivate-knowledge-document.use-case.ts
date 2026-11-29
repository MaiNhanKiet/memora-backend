import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  KnowledgeDocument,
  KnowledgeDocumentActionRequest,
} from '@app/contracts';
import { decideDeactivate } from '../domain/knowledge-document';
import { knowledgeErrors, KnowledgeReason } from './knowledge.errors';
import { requireDocumentId } from './knowledge.validation';
import { toKnowledgeDocument } from './knowledge-document.mapper';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentRepository,
} from './knowledge-document.repository';
import type { KnowledgeIndexJob } from './knowledge-index-queue.port';
import { KnowledgeJobDispatcher } from './knowledge-job-dispatcher';

/**
 * KNOW-006. ACTIVE becomes INACTIVE and REMOVING, and a removal job is queued after the
 * commit. A repeat is idempotent: an INACTIVE (or SUPERSEDED) document that is already
 * removed is returned unchanged; one whose removal is still open or failed is queued again.
 */
@Injectable()
export class DeactivateKnowledgeDocumentUseCase {
  private readonly logger = new Logger(DeactivateKnowledgeDocumentUseCase.name);

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    private readonly dispatcher: KnowledgeJobDispatcher,
  ) {}

  async execute(
    request: KnowledgeDocumentActionRequest,
  ): Promise<KnowledgeDocument> {
    requireUserActor(parseVerifiedActor(request.actor));
    const documentId = requireDocumentId(request.documentId);
    const existing = await this.documents.findById(documentId);
    if (existing === undefined) {
      throw knowledgeErrors.notFound(KnowledgeReason.DOCUMENT_NOT_FOUND);
    }

    const now = new Date();
    const outcome = await this.documents.withKeyLock(
      existing.documentKey,
      async (tx) => {
        const current = await tx.findById(documentId);
        if (current === undefined) {
          throw knowledgeErrors.notFound(KnowledgeReason.DOCUMENT_NOT_FOUND);
        }
        const decision = decideDeactivate(
          current.status,
          current.ingestionStatus,
        );
        if (decision === 'INVALID_STATE') {
          throw knowledgeErrors.conflict(KnowledgeReason.INVALID_STATE);
        }
        if (decision === 'NOOP') {
          return { document: current, jobs: [] as KnowledgeIndexJob[] };
        }
        this.dispatcher.assertAvailable();
        const seq = current.requestSeq + 1;
        const document = await tx.update(current.id, {
          ...(decision === 'DEACTIVATE'
            ? { status: 'INACTIVE' as const, deactivatedAt: now }
            : {}),
          ingestionStatus: 'REMOVING',
          lastIngestionError: null,
          requestSeq: seq,
        });
        return {
          document,
          jobs: [{ kind: 'REMOVE', documentId: current.id, seq } as const],
        };
      },
    );

    await this.dispatcher.dispatch(outcome.jobs);
    this.logger.log(
      `Knowledge document deactivate: id=${documentId} jobs=${outcome.jobs.length}`,
    );
    if (outcome.jobs.length === 0) {
      return toKnowledgeDocument(outcome.document);
    }
    const latest = await this.documents.findById(documentId);
    return toKnowledgeDocument(latest ?? outcome.document);
  }
}
