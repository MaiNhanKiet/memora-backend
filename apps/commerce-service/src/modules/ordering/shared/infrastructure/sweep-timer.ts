import {
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';

/**
 * Looks for work again and again, every half a minute if nothing else is said. A step that is cut off by a
 * stop is safe: each one is a transaction, and the next run goes on.
 */
export abstract class SweepTimer
  implements OnApplicationBootstrap, OnModuleDestroy
{
  protected readonly everyMs: number = 30_000;
  private readonly logger = new Logger(this.constructor.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  protected abstract sweep(now: Date): Promise<void>;

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      // A slow run is not started a second time on top of itself.
      this.running ??= this.run().finally(() => (this.running = undefined));
    }, this.everyMs);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      await this.sweep(new Date());
    } catch (error: unknown) {
      this.logger.warn(`This run was left out (${codeOf(error)})`);
    }
  }
}
