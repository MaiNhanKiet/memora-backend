import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Worker, type Job } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import {
  createMemoraWorkerOptions,
  registerWorkerJobLogging,
} from '@app/queue';
import { UpdateKnowledgeIndexUseCase } from '../application/update-knowledge-index.use-case';
import { KNOWLEDGE_QUEUE_NAME, RETRY_DELAYS_MS } from './knowledge-queue';

/** One document at a time: LightRAG has a single writer. */
@Injectable()
export class KnowledgeIndexingWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KnowledgeIndexingWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly index: UpdateKnowledgeIndexUseCase,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>(
      'experience.knowledgeQueue',
    );
    if (queueRedis === undefined) return;
    this.worker = new Worker(
      KNOWLEDGE_QUEUE_NAME,
      (job: Job<{ documentId: string }>) =>
        this.index.run(
          job.data.documentId,
          job.attemptsMade + 1 >= (job.opts.attempts ?? 1),
        ),
      {
        ...createMemoraWorkerOptions({
          ...queueRedis,
          role: 'worker',
          workerConcurrency: 1,
        }),
        settings: {
          // The number of tries that failed so far.
          backoffStrategy: (failed: number) =>
            RETRY_DELAYS_MS[failed - 1] ?? RETRY_DELAYS_MS[0],
        },
      },
    );
    registerWorkerJobLogging(this.worker, KNOWLEDGE_QUEUE_NAME, this.logger);
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Knowledge queue worker error: ${error.name}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
