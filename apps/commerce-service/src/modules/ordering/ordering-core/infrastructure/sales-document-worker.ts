import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PoolClient } from 'pg';
import { CommerceDatabaseService } from '../../../../persistence/prisma/commerce-database.service';
import {
  SALES_DOCUMENTS_REPOSITORY,
  type SalesDocumentsRepository,
} from '../application/sales-documents.repository';
import { SalesDocumentsUseCases } from '../application/sales-documents.use-cases';
import { SALES_DOCUMENTS_CHANNEL } from './prisma-sales-documents.repository';
import { SALES_STORAGE_CONFIG } from './sales-document-storage.adapter';

const RETRY_DELAY_MS = 5_000;

@Injectable()
export class SalesDocumentWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(SalesDocumentWorker.name);
  private connection?: PoolClient;
  private reconnectTimer?: NodeJS.Timeout;
  private workTimer?: NodeJS.Timeout;
  private stopped = false;
  private running = false;
  private wakeRequested = false;

  constructor(
    private readonly config: ConfigService,
    private readonly database: CommerceDatabaseService,
    @Inject(SALES_DOCUMENTS_REPOSITORY)
    private readonly repository: SalesDocumentsRepository,
    private readonly documents: SalesDocumentsUseCases,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get(SALES_STORAGE_CONFIG)) void this.listen();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.workTimer);
    // Destroy this checked-out connection so LISTEN never leaks into the shared pool.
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
      client.on('error', this.onConnectionError);
      client.on('notification', this.onNotification);
      await client.query(`LISTEN ${SALES_DOCUMENTS_CHANNEL}`);
      if (this.connection === client) this.wake();
    } catch (error) {
      if (client && this.connection !== client) return;
      this.onConnectionError(error);
    }
  }

  private readonly onConnectionError = (error: unknown): void => {
    const client = this.connection;
    this.connection = undefined;
    client?.removeListener('notification', this.onNotification);
    client?.release(true);
    clearTimeout(this.workTimer);
    if (this.stopped) return;
    this.logError('sales_document_listener_disconnected', error);
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => void this.listen(), RETRY_DELAY_MS);
  };

  private readonly onNotification = (): void => this.wake();

  private wake(): void {
    if (this.stopped || !this.connection) return;
    clearTimeout(this.workTimer);
    if (this.running) {
      this.wakeRequested = true;
      return;
    }
    void this.drain();
  }

  private async drain(): Promise<void> {
    this.running = true;
    let nextRunAt: Date | undefined;
    try {
      do {
        this.wakeRequested = false;
        while (
          !this.stopped &&
          this.connection &&
          (await this.documents.processNext())
        ) {
          // Claim and process due documents one at a time per worker.
        }
        if (!this.stopped && this.connection)
          nextRunAt = await this.repository.nextRunAt();
      } while (this.wakeRequested && !this.stopped && this.connection);
    } catch (error) {
      this.logError('sales_document_worker_failed', error);
      nextRunAt = new Date(Date.now() + RETRY_DELAY_MS);
    } finally {
      this.running = false;
      if (nextRunAt && this.connection && !this.stopped) {
        const delay = Math.max(50, nextRunAt.getTime() - Date.now());
        this.workTimer = setTimeout(() => this.wake(), delay);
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
