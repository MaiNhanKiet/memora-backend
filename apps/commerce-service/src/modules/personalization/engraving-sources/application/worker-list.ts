import { Logger } from '@nestjs/common';
import { ENGRAVING_REASONS } from '@app/contracts';
import { outage } from '../../../shared/outage';

const CACHE_MS = 10 * 60 * 1000;

/**
 * A list of the worker that almost never changes, so it is asked once in ten minutes, and an old
 * answer is better than none. 503 without one.
 */
export class WorkerList<T> {
  private readonly logger = new Logger(WorkerList.name);
  private known?: T;
  private freshUntil = 0;
  private running?: Promise<T>;

  constructor(
    private readonly name: string,
    private readonly read: () => Promise<T>,
  ) {}

  async get(): Promise<T> {
    if (this.known && Date.now() < this.freshUntil) return this.known;
    this.running ??= this.refresh().finally(() => {
      this.running = undefined;
    });
    try {
      return await this.running;
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`The ${this.name} were not read (${reason})`);
      if (this.known) return this.known;
      throw outage(ENGRAVING_REASONS.WORKER_UNAVAILABLE);
    }
  }

  private async refresh(): Promise<T> {
    this.known = await this.read();
    this.freshUntil = Date.now() + CACHE_MS;
    return this.known;
  }
}
