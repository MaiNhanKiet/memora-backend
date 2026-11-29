import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, Worker, type Job } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import {
  createMemoraWorkerOptions,
  registerWorkerJobLogging,
} from '@app/queue';
import type {
  KnowledgeIndexJob,
  KnowledgeJobKind,
} from '../application/knowledge-index-queue.port';
import { ProcessKnowledgeIndexJobUseCase } from '../application/process-knowledge-index-job.use-case';
import {
  KNOWLEDGE_BACKOFF_TYPE,
  KNOWLEDGE_INDEX_JOB_NAME,
  KNOWLEDGE_INDEXING_QUEUE,
  KNOWLEDGE_JOB_ATTEMPTS,
  KNOWLEDGE_RETRY_DELAYS_MS,
  KNOWLEDGE_WORKER_CONCURRENCY,
} from '../knowledge-indexing.constants';

/**
 * Consumer of the KNOW-INT queue. It uses its own worker connection (role=worker) and starts
 * only when QUEUE_REDIS_* is configured. Retries use the 30 s / 2 min / 8 min schedule.
 * A permanent failure (already recorded on the document) throws UnrecoverableError, so
 * BullMQ does not retry it; a retryable one rethrows until the last attempt.
 */
@Injectable()
export class KnowledgeIndexingWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KnowledgeIndexingWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly processJob: ProcessKnowledgeIndexJobUseCase,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>(
      'experience.knowledgeQueue',
    );
    if (queueRedis === undefined) {
      this.logger.warn(
        'QUEUE_REDIS_* is not set: knowledge indexing jobs will not run',
      );
      return;
    }
    const options = createMemoraWorkerOptions({
      ...queueRedis,
      role: 'worker',
      workerConcurrency: KNOWLEDGE_WORKER_CONCURRENCY,
    });
    this.worker = new Worker(
      KNOWLEDGE_INDEXING_QUEUE,
      (job: Job) => this.handle(job),
      {
        ...options,
        settings: {
          backoffStrategy: (attemptsMade: number, type?: string) =>
            type === KNOWLEDGE_BACKOFF_TYPE ? retryDelayMs(attemptsMade) : 0,
        },
      },
    );
    registerWorkerJobLogging(
      this.worker,
      KNOWLEDGE_INDEXING_QUEUE,
      this.logger,
    );
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Knowledge queue worker error: ${error.name}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }

  private async handle(job: Job): Promise<void> {
    const parsed = parseJob(job);
    if (parsed === undefined) {
      throw new UnrecoverableError('Job has no document id');
    }
    const attempts = job.opts.attempts ?? KNOWLEDGE_JOB_ATTEMPTS;
    const isFinalAttempt = job.attemptsMade + 1 >= attempts;
    // A KnowledgeJobRetryError propagates: BullMQ retries it with the backoff above.
    const outcome = await this.processJob.execute(parsed, isFinalAttempt);
    if (outcome.kind === 'FAILED') {
      throw new UnrecoverableError(outcome.code);
    }
  }
}

function parseJob(job: Job): KnowledgeIndexJob | undefined {
  const data: unknown = job.data;
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }
  const record = data as Record<string, unknown>;
  if (typeof record.documentId !== 'string' || typeof record.seq !== 'number') {
    return undefined;
  }
  const kind: KnowledgeJobKind =
    job.name === KNOWLEDGE_INDEX_JOB_NAME ? 'INDEX' : 'REMOVE';
  return { kind, documentId: record.documentId, seq: record.seq };
}

/** attemptsMade counts the failure that just happened: 1 -> 30 s, 2 -> 2 min, 3 -> 8 min. */
export function retryDelayMs(attemptsMade: number): number {
  const delays = KNOWLEDGE_RETRY_DELAYS_MS;
  return delays[Math.min(Math.max(attemptsMade, 1), delays.length) - 1] ?? 0;
}
