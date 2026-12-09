import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Worker, type Queue } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import {
  createMemoraWorkerOptions,
  registerWorkerJobLogging,
} from '@app/queue';
import { DeleteRetainedArtworkUseCase } from '../application/delete-retained-artwork.use-case';
import {
  ARTWORK_RETENTION_INTERVAL_MS,
  ARTWORK_RETENTION_JOB_NAME,
  ARTWORK_RETENTION_QUEUE,
  ARTWORK_RETENTION_SCHEDULER_ID,
} from '../data-rights.constants';

/**
 * DATA-01: registers the hourly repeatable job (one BullMQ job scheduler per queue, however many
 * instances start) and consumes it. A failed run is not retried; the next tick checks every row
 * still waiting. The queue connection comes from the BullModule root registered by
 * SourceProcessingModule.
 */
@Injectable()
export class ArtworkRetentionWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ArtworkRetentionWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly retention: DeleteRetainedArtworkUseCase,
    @InjectQueue(ARTWORK_RETENTION_QUEUE) private readonly queue: Queue,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>('queueRedis');
    if (queueRedis === undefined) {
      this.logger.warn(
        'QUEUE_REDIS_* is not set: the artwork retention is off',
      );
      return;
    }
    this.worker = new Worker(
      ARTWORK_RETENTION_QUEUE,
      async () => {
        const summary = await this.retention.run(new Date());
        if (summary.deleted > 0 || summary.failed > 0)
          this.logger.log(
            `Artwork retention: ${summary.checked} checked, ${summary.deleted} deleted, ${summary.failed} failed`,
          );
      },
      {
        ...createMemoraWorkerOptions({
          ...queueRedis,
          role: 'worker',
          workerConcurrency: 1,
        }),
      },
    );
    registerWorkerJobLogging(this.worker, ARTWORK_RETENTION_QUEUE, this.logger);
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Artwork retention worker error: ${error.name}`);
    });
    // Fire and forget: a Redis outage at boot must not stop the service.
    void this.queue
      .upsertJobScheduler(
        ARTWORK_RETENTION_SCHEDULER_ID,
        { every: ARTWORK_RETENTION_INTERVAL_MS },
        {
          name: ARTWORK_RETENTION_JOB_NAME,
          opts: { removeOnComplete: 20, removeOnFail: 50, attempts: 1 },
        },
      )
      .catch((error: unknown) => {
        this.logger.error(
          `Artwork retention schedule failed: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
