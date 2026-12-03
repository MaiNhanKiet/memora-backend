import { memoraQueueName } from '@app/queue';

/** BullMQ queue of KNOW-INT: `lightrag-knowledge-indexing` on the shared Redis (DB 2). */
export const KNOWLEDGE_INDEXING_QUEUE = memoraQueueName(
  'lightrag',
  'knowledge-indexing',
);
export const KNOWLEDGE_INDEX_JOB_NAME = 'index';
export const KNOWLEDGE_REMOVE_JOB_NAME = 'remove';
export const KNOWLEDGE_BACKOFF_TYPE = 'knowledge-indexing';

/** One run plus three retries. */
export const KNOWLEDGE_JOB_ATTEMPTS = 4;
/** Delay before retry 1, 2 and 3: 30 s, 2 min, 8 min. */
export const KNOWLEDGE_RETRY_DELAYS_MS = [30_000, 120_000, 480_000];

/**
 * One job at a time: the index and removal jobs of a document then never overlap, and the
 * LightRAG service (single writer per workspace) is not hit in parallel.
 */
export const KNOWLEDGE_WORKER_CONCURRENCY = 1;

/** A removal is a small call; it never needs the index timeout. */
export const LIGHTRAG_REMOVE_TIMEOUT_MS = 120_000;
