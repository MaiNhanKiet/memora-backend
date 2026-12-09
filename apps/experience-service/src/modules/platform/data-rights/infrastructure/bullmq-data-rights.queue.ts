import { Logger, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { QueueRedisEnv } from '@app/config';
import { createBullMqSharedOptions } from '@app/queue';
import {
  dataRightsJobId,
  type DataRightsExecutionJob,
  type DataRightsQueuePort,
} from '../application/data-rights-queue.port';
import {
  DATA_RIGHTS_EXECUTION_JOB_NAME,
  DATA_RIGHTS_EXECUTION_QUEUE,
  DATA_RIGHTS_JOB_ATTEMPTS,
  DATA_RIGHTS_JOB_BACKOFF_MS,
} from '../data-rights.constants';

/** Producer of the data-rights execution. The connection is lazy: Redis down fails `enqueue`. */
export class BullMqDataRightsQueue
  implements DataRightsQueuePort, OnModuleDestroy
{
  readonly available = true;
  private readonly queue: Queue;

  constructor(queueRedis: QueueRedisEnv) {
    this.queue = new Queue(
      DATA_RIGHTS_EXECUTION_QUEUE,
      createBullMqSharedOptions({ ...queueRedis, role: 'producer' }),
    );
    this.queue.on('error', (error: Error) => {
      new Logger('DataRightsQueue').error(
        `Data-rights queue error: ${error.name}`,
      );
    });
  }

  async enqueue(job: DataRightsExecutionJob): Promise<void> {
    await this.queue.add(
      DATA_RIGHTS_EXECUTION_JOB_NAME,
      { caseId: job.caseId, attempt: job.attempt },
      {
        jobId: dataRightsJobId(job),
        attempts: DATA_RIGHTS_JOB_ATTEMPTS,
        backoff: { type: 'exponential', delay: DATA_RIGHTS_JOB_BACKOFF_MS },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
  }
}

/** Used when QUEUE_REDIS_* is not set: START answers 503 before any change. */
export class UnconfiguredDataRightsQueue implements DataRightsQueuePort {
  readonly available = false;

  enqueue(): Promise<void> {
    return Promise.reject(new Error('Data-rights queue is not configured'));
  }
}
