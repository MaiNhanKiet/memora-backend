import {
  Inject,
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
import {
  NOTIFICATION_CONFIG,
  type NotificationConfig,
} from '../application/notification.config';
import {
  NOTIFICATION_PUSH_MAX_ATTEMPTS,
  NOTIFICATION_PUSH_QUEUE,
  NOTIFICATION_PUSH_WORKER_CONCURRENCY,
} from '../application/notification.constants';
import { ProcessPushDeliveryUseCase } from '../application/process-push-delivery.use-case';

/**
 * Consumer of `platform-push`. Starts only when push is enabled (PUSH_ENABLED, service account
 * file and QUEUE_REDIS_*). One job per device: a failure on one device never blocks another.
 */
@Injectable()
export class NotificationPushWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationPushWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    @Inject(NOTIFICATION_CONFIG)
    private readonly notificationConfig: NotificationConfig,
    private readonly processPush: ProcessPushDeliveryUseCase,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>(
      'experience.knowledgeQueue',
    );
    if (!this.notificationConfig.pushEnabled || queueRedis === undefined) {
      return;
    }
    this.worker = new Worker(
      NOTIFICATION_PUSH_QUEUE,
      (job: Job) => this.handle(job),
      createMemoraWorkerOptions({
        ...queueRedis,
        role: 'worker',
        workerConcurrency: NOTIFICATION_PUSH_WORKER_CONCURRENCY,
      }),
    );
    registerWorkerJobLogging(this.worker, NOTIFICATION_PUSH_QUEUE, this.logger);
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Push queue worker error: ${error.name}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }

  private async handle(job: Job): Promise<void> {
    const data: unknown = job.data;
    const deliveryId =
      typeof data === 'object' && data !== null
        ? (data as Record<string, unknown>).deliveryId
        : undefined;
    if (typeof deliveryId !== 'string') {
      throw new UnrecoverableError('Job has no delivery id');
    }
    const attempts = job.opts.attempts ?? NOTIFICATION_PUSH_MAX_ATTEMPTS;
    // A transient send error propagates: BullMQ retries it with the job's backoff.
    const outcome = await this.processPush.execute(
      deliveryId,
      job.attemptsMade + 1 >= attempts,
    );
    if (outcome.kind === 'FAILED') {
      throw new UnrecoverableError(outcome.reason);
    }
  }
}
