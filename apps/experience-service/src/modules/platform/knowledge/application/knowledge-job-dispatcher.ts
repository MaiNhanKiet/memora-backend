import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  KNOWLEDGE_DOCUMENT_REPOSITORY,
  type KnowledgeDocumentRepository,
} from './knowledge-document.repository';
import {
  KNOWLEDGE_INDEX_QUEUE_PORT,
  type KnowledgeIndexJob,
  type KnowledgeIndexQueuePort,
} from './knowledge-index-queue.port';
import { knowledgeErrors, KnowledgeReason } from './knowledge.errors';

export const QUEUE_UNAVAILABLE_CODE = 'QUEUE_UNAVAILABLE';

/**
 * Enqueues KNOW-INT jobs after the database commit. A job that cannot be queued would leave
 * the document QUEUED or REMOVING forever, so it is marked FAILED with QUEUE_UNAVAILABLE;
 * KNOW-007 (reindex) or a repeated deactivate then queues it again.
 */
@Injectable()
export class KnowledgeJobDispatcher {
  private readonly logger = new Logger(KnowledgeJobDispatcher.name);

  constructor(
    @Inject(KNOWLEDGE_INDEX_QUEUE_PORT)
    private readonly queue: KnowledgeIndexQueuePort,
    @Inject(KNOWLEDGE_DOCUMENT_REPOSITORY)
    private readonly documents: KnowledgeDocumentRepository,
  ) {}

  /** Call before changing any state, so an unconfigured queue changes nothing. */
  assertAvailable(): void {
    if (!this.queue.available) {
      throw knowledgeErrors.unavailable(KnowledgeReason.QUEUE_UNAVAILABLE);
    }
  }

  async dispatch(jobs: readonly KnowledgeIndexJob[]): Promise<void> {
    for (const job of jobs) {
      try {
        await this.queue.enqueue(job);
      } catch (error: unknown) {
        this.logger.error(
          `Knowledge ${job.kind} job was not queued: document=${job.documentId} seq=${job.seq} ${error instanceof Error ? error.name : 'unknown error'}`,
        );
        await this.markNotQueued(job);
      }
    }
  }

  private async markNotQueued(job: KnowledgeIndexJob): Promise<void> {
    try {
      const document = await this.documents.findById(job.documentId);
      if (document === undefined) {
        return;
      }
      await this.documents.withKeyLock(document.documentKey, async (tx) => {
        const current = await tx.findById(job.documentId);
        const waiting = job.kind === 'INDEX' ? 'QUEUED' : 'REMOVING';
        if (
          current !== undefined &&
          current.requestSeq === job.seq &&
          current.ingestionStatus === waiting
        ) {
          await tx.update(job.documentId, {
            ingestionStatus: 'FAILED',
            lastIngestionError: QUEUE_UNAVAILABLE_CODE,
          });
        }
      });
    } catch (error: unknown) {
      this.logger.error(
        `Could not mark document ${job.documentId} as not queued: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    }
  }
}
