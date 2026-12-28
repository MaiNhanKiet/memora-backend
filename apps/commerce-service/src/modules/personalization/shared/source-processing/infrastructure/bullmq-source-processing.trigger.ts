import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  SOURCE_PROCESSING_REPOSITORY,
  type SourceProcessingRepository,
} from '../application/source-processing.repository';
import type { SourceProcessingTrigger } from '../source-processing.port';
import {
  SOURCE_PROCESSING_ATTEMPTS,
  SOURCE_PROCESSING_BACKOFF_TYPE,
  SOURCE_PROCESSING_JOB_NAME,
  SOURCE_PROCESSING_QUEUE,
} from '../source-processing.constants';

/**
 * Producer side of PERSO-013. Job id = `${sourceId}-r${revision}` (BullMQ refuses a `:` in a
 * custom id), so a repeated enqueue of the same revision is a no-op while a re-segmentation
 * (PERSO-035, new revision) is a new job. Jobs queued before this change keep the id
 * `sourceId` and carry no revision; the consumer treats them as current.
 * A job that cannot be queued marks the source PROCESSING_FAILED, then the error is rethrown.
 */
@Injectable()
export class BullMqSourceProcessingTrigger implements SourceProcessingTrigger {
  private readonly logger = new Logger(BullMqSourceProcessingTrigger.name);

  constructor(
    @InjectQueue(SOURCE_PROCESSING_QUEUE) private readonly queue: Queue,
    @Inject(SOURCE_PROCESSING_REPOSITORY)
    private readonly sources: SourceProcessingRepository,
  ) {}

  async enqueue(sourceId: string, revision = 0): Promise<void> {
    try {
      await this.queue.add(
        SOURCE_PROCESSING_JOB_NAME,
        { sourceId, revision },
        {
          jobId: `${sourceId}-r${revision}`,
          attempts: SOURCE_PROCESSING_ATTEMPTS,
          backoff: { type: SOURCE_PROCESSING_BACKOFF_TYPE },
        },
      );
    } catch (error: unknown) {
      await this.markNotQueued(sourceId, revision);
      throw error;
    }
  }

  /** Best effort: the queue error is what the caller sees. */
  private async markNotQueued(
    sourceId: string,
    revision: number,
  ): Promise<void> {
    try {
      await this.sources.markNotQueued(sourceId, revision, new Date());
    } catch (error: unknown) {
      this.logger.error(
        `Source ${sourceId} could not be marked as not queued: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
