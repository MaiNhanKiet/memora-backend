import { memoraQueueName, type FailSafeQueueProducer } from '@app/queue';
import type { KnowledgeQueue } from '../application/knowledge-queue.port';

export const KNOWLEDGE_QUEUE_NAME = memoraQueueName(
  'lightrag',
  'knowledge-indexing',
);

/** Before try 2, 3 and 4. */
export const RETRY_DELAYS_MS = [30_000, 120_000, 480_000];

/** The id of a document is the id of its job, so one document never has two jobs. */
export class BullMqKnowledgeQueue implements KnowledgeQueue {
  readonly available = true;

  constructor(private readonly producer: FailSafeQueueProducer) {}

  add(documentId: string): Promise<void> {
    return this.producer.add(
      'update-index',
      { documentId },
      {
        jobId: documentId,
        attempts: RETRY_DELAYS_MS.length + 1,
        backoff: { type: 'custom' },
        // A finished job would keep the next one of this document out.
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  }

  onModuleDestroy(): Promise<void> {
    return this.producer.close();
  }
}

export class UnconfiguredKnowledgeQueue implements KnowledgeQueue {
  readonly available = false;

  add(): Promise<void> {
    return Promise.reject(new Error('QUEUE_REDIS_* is not set'));
  }
}
