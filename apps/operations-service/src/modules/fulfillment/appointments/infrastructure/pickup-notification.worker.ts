import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  PICKUP_NOTIFICATIONS,
  type PickupNotificationRepository,
} from '../application/pickup-notification.repository';
import { ProcessPickupNotificationUseCase } from '../application/process-pickup-notification.use-case';

@Injectable()
export class PickupNotificationWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(PickupNotificationWorker.name);
  private timer?: NodeJS.Timeout;
  private stopped = false;

  constructor(
    @Inject(PICKUP_NOTIFICATIONS)
    private readonly repository: PickupNotificationRepository,
    private readonly processor: ProcessPickupNotificationUseCase,
  ) {}

  onApplicationBootstrap() {
    this.schedule(0);
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(delay: number) {
    if (!this.stopped)
      this.timer = setTimeout(() => void this.drain(), delay).unref();
  }

  private async drain() {
    try {
      const now = new Date();
      const jobs = await this.repository.claimDue(
        now,
        new Date(now.getTime() + 5 * 60_000),
        this.processor.configured,
      );
      for (const job of jobs) {
        if (this.stopped) break;
        try {
          await this.processor.process(job);
        } catch (error: unknown) {
          this.logger.warn('Fulfillment task will be retried', {
            orderId: job.orderId,
            eventType: job.eventType,
            errorType: error instanceof Error ? error.name : 'unknown',
          });
        }
      }
    } catch (error: unknown) {
      this.logger.error('Pickup notification queue unavailable', {
        errorType: error instanceof Error ? error.name : 'unknown',
      });
    } finally {
      this.schedule(60_000);
    }
  }
}
