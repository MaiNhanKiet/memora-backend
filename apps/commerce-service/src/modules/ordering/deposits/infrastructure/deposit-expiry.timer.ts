import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { ExpireDepositsUseCase } from '../application/expire-deposits.use-case';

const EVERY_MS = 30_000;

@Injectable()
export class DepositExpiryTimer
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(DepositExpiryTimer.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(private readonly expireDeposits: ExpireDepositsUseCase) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      // A slow run is not started a second time on top of itself.
      this.running ??= this.run().finally(() => (this.running = undefined));
    }, EVERY_MS);
    this.timer.unref();
  }

  /** A deposit that is being settled is safe: each step is one transaction, and the next run goes on. */
  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      await this.expireDeposits.run(new Date());
    } catch (error: unknown) {
      this.logger.warn(`Deposits were not checked (${codeOf(error)})`);
    }
  }
}
