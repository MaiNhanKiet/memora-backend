import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { RECONCILE_TICK_MS } from '../domain/refund-payout-status';
import {
  PAYOUT_GATEWAY,
  type PayoutGateway,
} from '../application/payout.gateway';
import {
  RECONCILE_BATCH,
  RefundPayoutUseCases,
} from '../application/refund-payout.use-cases';

const FIRST_RUN_MS = 15_000;

/**
 * C3 (WP10): every 2 minutes, reconciles PROCESSING/UNKNOWN refund payouts that are due (each
 * payout backs off on its own and stops after 7 days). Runs only when PAYOS_PAYOUT_* keys are
 * set; status reads continue when COMMERCE_PAYOS_PAYOUT_ENABLED is turned off later.
 */
@Injectable()
export class RefundPayoutReconcileWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(RefundPayoutReconcileWorker.name);
  private timer?: NodeJS.Timeout;
  private stopped = false;
  private running = false;

  constructor(
    private readonly payouts: RefundPayoutUseCases,
    @Inject(PAYOUT_GATEWAY) private readonly gateway: PayoutGateway,
  ) {}

  onApplicationBootstrap(): void {
    if (this.gateway.configured) this.schedule(FIRST_RUN_MS);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(delay: number) {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), delay);
    this.timer.unref();
  }

  private async tick(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      while (
        !this.stopped &&
        (await this.payouts.reconcileDue(new Date())) >= RECONCILE_BATCH
      ) {
        // A full batch: more payouts may be due.
      }
    } catch (error: unknown) {
      this.logger.warn({
        event: 'refund_payout_worker_failed',
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
    } finally {
      this.running = false;
      this.schedule(RECONCILE_TICK_MS);
    }
  }
}
