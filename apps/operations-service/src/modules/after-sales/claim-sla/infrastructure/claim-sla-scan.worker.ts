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
import { ClaimSlaScanUseCase } from '../application/claim-sla-scan.use-case';
import {
  CLAIM_SLA_QUEUE,
  CLAIM_SLA_SCAN_INTERVAL_MS,
  CLAIM_SLA_SCAN_JOB_NAME,
  CLAIM_SLA_SCAN_SCHEDULER_ID,
} from '../claim-sla.constants';

/**
 * Registers the 15-minute repeatable job (a BullMQ job scheduler, one per queue however many
 * instances start) and consumes it. A run that fails is not retried: the next tick scans again.
 * The queue connection comes from the BullModule root registered by SourceProcessingModule.
 */
@Injectable()
export class ClaimSlaScanWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ClaimSlaScanWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly scan: ClaimSlaScanUseCase,
    @InjectQueue(CLAIM_SLA_QUEUE) private readonly queue: Queue,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>('queueRedis');
    if (queueRedis === undefined) {
      this.logger.warn('QUEUE_REDIS_* is not set: the claim SLA scan is off');
      return;
    }
    this.worker = new Worker(
      CLAIM_SLA_QUEUE,
      async () => {
        const summary = await this.scan.run(new Date());
        this.logger.log(
          `Claim SLA scan: ${summary.claims} claims, ${summary.created} created, ${summary.updated} updated, ${summary.notified} notified, ${summary.failedClaims} failed`,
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
    registerWorkerJobLogging(this.worker, CLAIM_SLA_QUEUE, this.logger);
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Claim SLA queue worker error: ${error.name}`);
    });
    // Fire and forget: a Redis outage at boot must not stop the service.
    void this.queue
      .upsertJobScheduler(
        CLAIM_SLA_SCAN_SCHEDULER_ID,
        { every: CLAIM_SLA_SCAN_INTERVAL_MS },
        {
          name: CLAIM_SLA_SCAN_JOB_NAME,
          opts: { removeOnComplete: 20, removeOnFail: 50, attempts: 1 },
        },
      )
      .catch((error: unknown) => {
        this.logger.error(
          `Claim SLA scan schedule failed: ${error instanceof Error ? error.name : 'unknown'}`,
        );
      });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
