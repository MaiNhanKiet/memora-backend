import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { AttemptImages } from '../application/attempt-images';

const EVERY_MS = 60_000;

@Injectable()
export class LostImageTimer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(LostImageTimer.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(private readonly images: AttemptImages) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      this.running ??= this.run().finally(() => (this.running = undefined));
    }, EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      await this.images.sweep(new Date());
    } catch (error: unknown) {
      this.logger.warn(`Lost prints were not looked for (${codeOf(error)})`);
    }
  }
}
