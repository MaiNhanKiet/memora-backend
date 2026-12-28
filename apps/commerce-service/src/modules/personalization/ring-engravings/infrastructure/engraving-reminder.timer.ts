import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { EngravingRemindersUseCase } from '../application/engraving-reminders.use-case';

/** A reminder counts days. */
const EVERY_MS = 60 * 60_000;

@Injectable()
export class EngravingReminderTimer
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(EngravingReminderTimer.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly reminders: EngravingRemindersUseCase) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      await this.reminders.run(new Date());
    } catch (error: unknown) {
      this.logger.warn(`Nobody was reminded (${codeOf(error)})`);
    }
  }
}
