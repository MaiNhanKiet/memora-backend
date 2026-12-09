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
import { RunDataRightsExecutionUseCase } from '../application/run-data-rights-execution.use-case';
import {
  DATA_RIGHTS_EXECUTION_QUEUE,
  DATA_RIGHTS_WORKER_CONCURRENCY,
} from '../data-rights.constants';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Consumer of the data-rights execution queue (own worker connection, only with QUEUE_REDIS_*).
 * The job id is the run id: a retried or stalled job of the same run takes over its own
 * execution; step failures never throw (they end the request FAILED).
 */
@Injectable()
export class DataRightsExecutionWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(DataRightsExecutionWorker.name);
  private worker: Worker | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly run: RunDataRightsExecutionUseCase,
  ) {}

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>(
      'experience.knowledgeQueue',
    );
    if (queueRedis === undefined) {
      this.logger.warn(
        'QUEUE_REDIS_* is not set: data-rights executions will not run',
      );
      return;
    }
    this.worker = new Worker(
      DATA_RIGHTS_EXECUTION_QUEUE,
      (job: Job) => this.handle(job),
      createMemoraWorkerOptions({
        ...queueRedis,
        role: 'worker',
        workerConcurrency: DATA_RIGHTS_WORKER_CONCURRENCY,
      }),
    );
    registerWorkerJobLogging(
      this.worker,
      DATA_RIGHTS_EXECUTION_QUEUE,
      this.logger,
    );
    this.worker.on('error', (error: Error) => {
      this.logger.error(`Data-rights worker error: ${error.name}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }

  private async handle(job: Job): Promise<void> {
    const data: unknown = job.data;
    const record =
      typeof data === 'object' && data !== null
        ? (data as Record<string, unknown>)
        : {};
    if (
      typeof record.caseId !== 'string' ||
      !UUID.test(record.caseId) ||
      typeof record.attempt !== 'number' ||
      job.id === undefined
    )
      throw new UnrecoverableError('Invalid data-rights job');
    await this.run.execute({
      caseId: record.caseId,
      attempt: record.attempt,
      runId: job.id,
    });
  }
}
