import { memoraQueueName, type FailSafeQueueProducer } from '@app/queue';
import type { BlankJob, BlankQueue } from '../application/ai-blanks.port';

export const BLANK_QUEUE = memoraQueueName('commerce', 'ai-blanks');

/** A step that throws is repeated until the time limit of the attempt has passed. */
const RETRY_MS = 10_000;
const RETRIES = 300;

export class BullmqBlankQueue implements BlankQueue {
  constructor(private readonly producer: FailSafeQueueProducer) {}

  add(job: BlankJob): Promise<void> {
    return this.producer.add('make-blank', job, {
      jobId: job.attemptId,
      attempts: RETRIES,
      backoff: { type: 'fixed', delay: RETRY_MS },
      removeOnComplete: true,
      removeOnFail: true,
    });
  }

  close(): Promise<void> {
    return this.producer.close();
  }
}
