import { Logger } from '@nestjs/common';
import { Queue, type JobsOptions, type QueueOptions } from 'bullmq';
import { createBullMqSharedOptions } from './queue-options';
import type { QueueRedisModuleOptions } from './queue.interfaces';

export type QueueFactory = (name: string, options: QueueOptions) => Queue;

export interface FailSafeQueueProducerOptions {
  /** Pause after a failure before a new connection is tried (default 30 s). */
  readonly retryAfterMs?: number;
  /** Longest wait for one `add` (default 5 s). */
  readonly addTimeoutMs?: number;
  readonly factory?: QueueFactory;
  readonly now?: () => number;
}

/**
 * Producer for a queue whose jobs are best effort (for example audit events): it never
 * opens a connection at construction, rejects `add` fast while Redis is unreachable, and
 * after a failure drops its connection and tries a new one only after `retryAfterMs`.
 * BullMQ keeps a failed first connection failed forever, hence the reconnect here.
 * Callers decide what a rejected `add` means; nothing here blocks a request for long.
 */
export class FailSafeQueueProducer {
  private readonly logger: Logger;
  private readonly retryAfterMs: number;
  private readonly addTimeoutMs: number;
  private readonly factory: QueueFactory;
  private readonly now: () => number;
  private queue: Queue | undefined;
  private blockedUntil = 0;

  constructor(
    private readonly queueName: string,
    private readonly redis: Omit<QueueRedisModuleOptions, 'role'>,
    options: FailSafeQueueProducerOptions = {},
  ) {
    this.logger = new Logger(`QueueProducer:${queueName}`);
    this.retryAfterMs = options.retryAfterMs ?? 30_000;
    this.addTimeoutMs = options.addTimeoutMs ?? 5_000;
    this.factory =
      options.factory ??
      ((name, queueOptions) => new Queue(name, queueOptions));
    this.now = options.now ?? Date.now;
  }

  async add(name: string, data: unknown, options: JobsOptions): Promise<void> {
    if (this.now() < this.blockedUntil) {
      throw new Error(`Queue ${this.queueName} is unavailable`);
    }
    const queue = this.open();
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        queue.add(name, data, options),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`Queue ${this.queueName} add timed out`));
          }, this.addTimeoutMs);
          timer.unref();
        }),
      ]);
    } catch (error: unknown) {
      this.reset(queue);
      throw error;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  async close(): Promise<void> {
    const queue = this.queue;
    this.queue = undefined;
    if (queue !== undefined) await queue.close().catch(() => undefined);
  }

  private open(): Queue {
    if (this.queue !== undefined) return this.queue;
    const queue = this.factory(
      this.queueName,
      createBullMqSharedOptions({ ...this.redis, role: 'producer' }),
    );
    queue.on('error', (error: Error) => {
      this.logger.error(`Queue connection error: ${error.name}`);
    });
    this.queue = queue;
    return queue;
  }

  private reset(queue: Queue): void {
    this.blockedUntil = this.now() + this.retryAfterMs;
    if (this.queue === queue) this.queue = undefined;
    void queue.close().catch(() => undefined);
  }
}
