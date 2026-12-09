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
import { PurgeOrderSourcesUseCase } from '../application/purge-order-sources.use-case';
import {
  ORDER_SOURCE_PURGE_INTERVAL_MS,
  ORDER_SOURCE_PURGE_JOB_NAME,
  ORDER_SOURCE_PURGE_QUEUE,
  ORDER_SOURCE_PURGE_SCHEDULER_ID,
} from '../source-retention.constants';

/**
 * C2: registers the hourly repeatable job (one BullMQ job scheduler per queue, however many
 * instances start) and consumes it. A failed run is not retried; the next tick picks up every
 * purge that is still due. The queue connection comes from the BullModule root registered by
 * SourceProcessingModule.
 */
@Injectable()
export class OrderSourcePurgeWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderSourcePurgeWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly purge: PurgeOrderSourcesUseCase,
    @InjectQueue(ORDER_SOURCE_PURGE_QUEUE) private readonly queue: Queue,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>('queueRedis');
    if (queueRedis === undefined) {
      this.logger.warn(
        'QUEUE_REDIS_* is not set: the order source-data purge is off',
      );
      return;
    }
    this.worker = new Worker(
      ORDER_SOURCE_PURGE_QUEUE,
      async () => {
        const summary = await this.purge.run(new Date());
        if (summary.due > 0)
          this.logger.log(
            `Order source purge: ${summary.due} due, ${summary.purged} purged, ${summary.failed} failed`,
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
    registerWorkerJobLogging(
      this.worker,
      ORDER_SOURCE_PURGE_QUEUE,
      this.logger,
    );
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Order source purge worker error: ${error.name}`);
    });
    // Fire and forget: a Redis outage at boot must not stop the service.
    void this.queue
      .upsertJobScheduler(
        ORDER_SOURCE_PURGE_SCHEDULER_ID,
        { every: ORDER_SOURCE_PURGE_INTERVAL_MS },
        {
          name: ORDER_SOURCE_PURGE_JOB_NAME,
          opts: { removeOnComplete: 20, removeOnFail: 50, attempts: 1 },
        },
      )
      .catch((error: unknown) => {
        this.logger.error(
          `Order source purge schedule failed: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
