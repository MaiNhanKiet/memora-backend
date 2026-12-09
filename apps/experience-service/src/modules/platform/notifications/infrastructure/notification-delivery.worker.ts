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
import {
  NOTIFICATION_DELIVERY_QUEUE,
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_WORKER_CONCURRENCY,
} from '../application/notification.constants';
import {
  ProcessNotificationDeliveryUseCase,
  type NotificationDeliveryOutcome,
} from '../application/process-notification-delivery.use-case';

/**
 * Consumer of the email delivery queue. Starts only when QUEUE_REDIS_* is configured.
 * A permanent failure (recorded on the row) is an UnrecoverableError, so BullMQ does not retry.
 */
@Injectable()
export class NotificationDeliveryWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationDeliveryWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly processDelivery: ProcessNotificationDeliveryUseCase,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>(
      'experience.knowledgeQueue',
    );
    if (queueRedis === undefined) {
      this.logger.warn(
        'QUEUE_REDIS_* is not set: notification emails will not be sent',
      );
      return;
    }
    this.worker = new Worker(
      NOTIFICATION_DELIVERY_QUEUE,
      (job: Job) => this.handle(job),
      createMemoraWorkerOptions({
        ...queueRedis,
        role: 'worker',
        workerConcurrency: NOTIFICATION_WORKER_CONCURRENCY,
      }),
    );
    registerWorkerJobLogging(
      this.worker,
      NOTIFICATION_DELIVERY_QUEUE,
      this.logger,
    );
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Notification queue worker error: ${error.name}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }

  private async handle(job: Job): Promise<void> {
    const data: unknown = job.data;
    const fields =
      typeof data === 'object' && data !== null
        ? (data as Record<string, unknown>)
        : {};
    const attempts = job.opts.attempts ?? NOTIFICATION_MAX_ATTEMPTS;
    const isFinalAttempt = job.attemptsMade + 1 >= attempts;
    // A send error propagates: BullMQ retries it with the exponential backoff of the job.
    let outcome: NotificationDeliveryOutcome;
    if (typeof fields.deliveryId === 'string') {
      outcome = await this.processDelivery.execute(
        fields.deliveryId,
        isFinalAttempt,
      );
    } else if (typeof fields.notificationId === 'string') {
      // Job queued before notification_deliveries existed (data was the notification id).
      outcome = await this.processDelivery.executeForNotification(
        fields.notificationId,
        isFinalAttempt,
      );
    } else {
      throw new UnrecoverableError('Job has no delivery id');
    }
    if (outcome.kind === 'FAILED') {
      throw new UnrecoverableError(outcome.reason);
    }
  }
}
