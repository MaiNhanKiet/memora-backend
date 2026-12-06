import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { CommerceDatabaseService } from '../../../../persistence/prisma/commerce-database.service';
import { ORDER_PAYMENT_ACTION_CHANNEL } from '../../../shared/order-payment-scheduling/infrastructure/prisma-order-payment-schedule';
import {
  ORDER_PAYMENT_ACTIONS_REPOSITORY,
  type OrderPaymentActionsRepository,
} from '../application/order-payment-actions.repository';
import { OrderPaymentActionsUseCases } from '../application/order-payment-actions.use-cases';

const RETRY_MS = 5_000;
const MAX_TIMER_MS = 2_147_483_647;

@Injectable()
export class OrderPaymentActionsWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(OrderPaymentActionsWorker.name);
  private connection?: PoolClient;
  private reconnectTimer?: NodeJS.Timeout;
  private workTimer?: NodeJS.Timeout;
  private stopped = false;
  private running = false;
  private wakeRequested = false;

  constructor(
    private readonly database: CommerceDatabaseService,
    @Inject(ORDER_PAYMENT_ACTIONS_REPOSITORY)
    private readonly repository: OrderPaymentActionsRepository,
    private readonly actions: OrderPaymentActionsUseCases,
  ) {}

  onApplicationBootstrap(): void {
    void this.listen();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.workTimer);
    this.connection?.release(true);
    this.connection = undefined;
  }

  private async listen(): Promise<void> {
    let client: PoolClient | undefined;
    try {
      client = await this.database.getPool().connect();
      if (this.stopped) {
        client.release(true);
        return;
      }
      this.connection = client;
      client.on('error', this.reconnect);
      client.on('notification', this.wake);
      await client.query(`LISTEN ${ORDER_PAYMENT_ACTION_CHANNEL}`);
      if (this.connection === client) this.wake();
    } catch (error: unknown) {
      if (!client || this.connection === client) this.reconnect(error);
    }
  }

  private readonly reconnect = (error: unknown): void => {
    this.connection?.release(true);
    this.connection = undefined;
    clearTimeout(this.workTimer);
    if (this.stopped) return;
    this.logError('order_payment_actions_listener_disconnected', error);
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => void this.listen(), RETRY_MS);
  };

  private readonly wake = (): void => {
    if (this.stopped || !this.connection) return;
    clearTimeout(this.workTimer);
    this.wakeRequested = true;
    if (!this.running) void this.drain();
  };

  private async drain(): Promise<void> {
    this.running = true;
    let nextRunAt: Date | undefined;
    try {
      do {
        this.wakeRequested = false;
        while (
          this.connection &&
          !this.stopped &&
          (await this.actions.processNext())
        ) {
          // Keep reading due work until no order can be claimed.
        }
        if (this.connection && !this.stopped)
          nextRunAt = await this.repository.nextRunAt();
      } while (this.wakeRequested && this.connection && !this.stopped);
    } catch (error: unknown) {
      this.logError('order_payment_actions_worker_failed', error);
      nextRunAt = new Date(Date.now() + RETRY_MS);
    } finally {
      this.running = false;
      if (nextRunAt && this.connection && !this.stopped) {
        const delay = Math.min(
          MAX_TIMER_MS,
          Math.max(50, nextRunAt.getTime() - Date.now()),
        );
        this.workTimer = setTimeout(this.wake, delay);
      }
    }
  }

  private logError(event: string, error: unknown): void {
    this.logger.warn({
      event,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}
