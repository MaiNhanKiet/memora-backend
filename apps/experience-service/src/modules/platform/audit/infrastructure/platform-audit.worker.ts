import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, Worker, type Job } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import { PLATFORM_AUDIT_QUEUE } from '@app/contracts';
import {
  createMemoraWorkerOptions,
  registerWorkerJobLogging,
} from '@app/queue';
import {
  InvalidAuditJobError,
  StoreAuditEventUseCase,
} from '../application/store-audit-event.use-case';
import { PLATFORM_AUDIT_WORKER_CONCURRENCY } from '../audit.constants';

/**
 * Consumer of the `platform-audit` queue (Gateway write requests and IAM security events, plan
 * B2/B4), own worker connection, only with QUEUE_REDIS_*. Database failures throw so BullMQ
 * retries (5 attempts, exponential backoff, set by the producer); an invalid job fails at once
 * and stays in the failed set for inspection. Payload fields are never logged.
 */
@Injectable()
export class PlatformAuditWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlatformAuditWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly store: StoreAuditEventUseCase,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>(
      'experience.knowledgeQueue',
    );
    if (queueRedis === undefined) {
      this.logger.warn(
        'QUEUE_REDIS_* is not set: platform audit events will not be stored',
      );
      return;
    }
    this.worker = new Worker(
      PLATFORM_AUDIT_QUEUE,
      (job: Job) => this.handle(job),
      createMemoraWorkerOptions({
        ...queueRedis,
        role: 'worker',
        workerConcurrency: PLATFORM_AUDIT_WORKER_CONCURRENCY,
      }),
    );
    registerWorkerJobLogging(this.worker, PLATFORM_AUDIT_QUEUE, this.logger);
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Platform audit worker error: ${error.name}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }

  /** Public for tests. */
  async handle(job: Pick<Job, 'data'>): Promise<void> {
    try {
      await this.store.execute(job.data);
    } catch (error: unknown) {
      if (error instanceof InvalidAuditJobError) {
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }
  }
}
