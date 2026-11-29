import { Inject, Injectable, Logger } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  KnowledgeDocument,
  KnowledgeDocumentActionRequest,
} from '@app/contracts';
import { canActivate, lightragDocId } from '../domain/knowledge-document';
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
 * KNOW-005. In one transaction under the per-key advisory lock: the document becomes ACTIVE
 * and QUEUED, the previous ACTIVE version of the key becomes SUPERSEDED and REMOVING.
 * The index and removal jobs are queued after the commit. The reviewer is the actor; the
 * uploader may activate their own document (D-AI-04).
 */
@Injectable()
export class ActivateKnowledgeDocumentUseCase {
  private readonly logger = new Logger(ActivateKnowledgeDocumentUseCase.name);

  constructor(
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
    private readonly dispatcher: KnowledgeJobDispatcher,
  ) {}

  async execute(
    request: KnowledgeDocumentActionRequest,
  ): Promise<KnowledgeDocument> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const documentId = requireDocumentId(request.documentId);
    const existing = await this.documents.findById(documentId);
    if (existing === undefined) {
      throw knowledgeErrors.notFound(KnowledgeReason.DOCUMENT_NOT_FOUND);
    }
    this.dispatcher.assertAvailable();

    const now = new Date();
    const outcome = await this.documents.withKeyLock(
      existing.documentKey,
      async (tx) => {
        const current = await tx.findById(documentId);
        if (current === undefined) {
          throw knowledgeErrors.notFound(KnowledgeReason.DOCUMENT_NOT_FOUND);
        }
        if (!canActivate(current.status)) {
          throw knowledgeErrors.conflict(KnowledgeReason.INVALID_STATE);
        }
        const jobs: KnowledgeIndexJob[] = [];
        const previous = await tx.findActiveOfKey(current.documentKey);
        if (previous !== undefined && previous.id !== current.id) {
          const seq = previous.requestSeq + 1;
          await tx.update(previous.id, {
            status: 'SUPERSEDED',
            ingestionStatus: 'REMOVING',
            lastIngestionError: null,
            deactivatedAt: now,
            requestSeq: seq,
          });
          jobs.push({ kind: 'REMOVE', documentId: previous.id, seq });
        }
        const seq = current.requestSeq + 1;
        const document = await tx.update(current.id, {
          status: 'ACTIVE',
          ingestionStatus: 'QUEUED',
          lastIngestionError: null,
          reviewedByUserId: actor.userId,
          reviewedAt: now,
          activatedAt: now,
          deactivatedAt: null,
          indexedAt: null,
          lightragDocId: lightragDocId(current.id),
          requestSeq: seq,
        });
        jobs.push({ kind: 'INDEX', documentId: current.id, seq });
        return { document, jobs };
      },
    );

    await this.dispatcher.dispatch(outcome.jobs);
    this.logger.log(
      `Knowledge document activated: id=${documentId} key=${existing.documentKey} jobs=${outcome.jobs.length}`,
    );
    const latest = await this.documents.findById(documentId);
    return toKnowledgeDocument(latest ?? outcome.document);
  }
}
