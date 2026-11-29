import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import { createBullMqSharedOptions } from '@app/queue';
import {
  knowledgeJobId,
  type KnowledgeIndexJob,
  type KnowledgeIndexQueuePort,
} from '../application/knowledge-index-queue.port';
import {
  KNOWLEDGE_BACKOFF_TYPE,
  KNOWLEDGE_INDEX_JOB_NAME,
  KNOWLEDGE_INDEXING_QUEUE,
  KNOWLEDGE_JOB_ATTEMPTS,
  KNOWLEDGE_REMOVE_JOB_NAME,
} from '../knowledge-indexing.constants';

/**
 * Producer side of KNOW-INT. The job id is deterministic per document and request
 * (`index-{id}-{seq}` / `remove-{id}-{seq}`), so queueing the same request twice is a no-op.
 * The connection is lazy: a Redis outage fails `enqueue`, not the boot.
 */
export class BullMqKnowledgeIndexQueue
  implements KnowledgeIndexQueuePort, OnModuleDestroy
{
  readonly available = true;
  private readonly queue: Queue;

  constructor(queueRedis: QueueRedisEnv) {
    this.queue = new Queue(
      KNOWLEDGE_INDEXING_QUEUE,
      createBullMqSharedOptions({ ...queueRedis, role: 'producer' }),
    );
    this.queue.on('error', (error: Error) => {
      new Logger('KnowledgeIndexQueue').error(
        `Knowledge queue error: ${error.name}`,
      );
    });
  }

  async enqueue(job: KnowledgeIndexJob): Promise<void> {
    await this.queue.add(
      job.kind === 'INDEX'
        ? KNOWLEDGE_INDEX_JOB_NAME
        : KNOWLEDGE_REMOVE_JOB_NAME,
      { documentId: job.documentId, seq: job.seq },
      {
        jobId: knowledgeJobId(job),
        attempts: KNOWLEDGE_JOB_ATTEMPTS,
        backoff: { type: KNOWLEDGE_BACKOFF_TYPE },
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}

/** Used when QUEUE_REDIS_* is not set: activation and re-index answer 503, nothing else. */
export class UnconfiguredKnowledgeIndexQueue implements KnowledgeIndexQueuePort {
  readonly available = false;

  enqueue(): Promise<void> {
    return Promise.reject(new Error('Knowledge queue is not configured'));
  }
}
