import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { RemindUndecidedUseCase } from '../application/remind-undecided.use-case';

/** The reminders count days; this is only often enough that a restart never skips one. */
const EVERY_MS = 10 * 60 * 1000;

@Injectable()
export class ShortageReminderTimer
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ShortageReminderTimer.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly remindUndecided: RemindUndecidedUseCase) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      await this.remindUndecided.run(new Date());
    } catch (error: unknown) {
      this.logger.warn(`Shortages were not checked (${codeOf(error)})`);
    }
  }
}
