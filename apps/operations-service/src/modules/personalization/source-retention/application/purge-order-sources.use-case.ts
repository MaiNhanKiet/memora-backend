import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
import {
  PERSONALIZATION_KEY_PREFIX,
  orderSourceObjectPrefixes,
} from '../domain/order-source-retention';
import {
  ORDER_SOURCE_PURGE_REPOSITORY,
  type OrderSourcePurgeRepository,
} from './order-source-purge.repository';

/** Orders purged per run; the rest wait for the next tick. */
export const ORDER_SOURCE_PURGE_BATCH = 20;

export interface OrderSourcePurgeSummary {
  readonly due: number;
  readonly purged: number;
  readonly failed: number;
}

/**
 * C2: deletes the source data of orders whose 30-day retention after a pre-lock cancellation has
 * ended. Objects first (every key under the order's personalization prefixes plus any key the DB
 * still references), then the DB references in one transaction. Deleting a missing object is not
 * an error, so a run that stops half way is simply repeated by the next tick.
 */
@Injectable()
export class PurgeOrderSourcesUseCase {
  private readonly logger = new Logger(PurgeOrderSourcesUseCase.name);

  constructor(
    @Inject(ORDER_SOURCE_PURGE_REPOSITORY)
    private readonly repository: OrderSourcePurgeRepository,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async run(now: Date): Promise<OrderSourcePurgeSummary> {
    const due = await this.repository.findDue(now, ORDER_SOURCE_PURGE_BATCH);
    let purged = 0;
    let failed = 0;
    for (const { orderId } of due) {
      try {
        await this.purge(orderId, now);
        purged += 1;
      } catch (cause: unknown) {
        failed += 1;
        const message =
          cause instanceof Error ? cause.message : 'Order source purge failed';
        this.logger.warn(`Order source purge failed for order ${orderId}`);
        await this.repository.recordFailure(orderId, now, message);
      }
    }
    return { due: due.length, purged, failed };
  }

  private async purge(orderId: string, now: Date) {
    const keys = new Set(
      (await this.repository.findRecordedObjectKeys(orderId)).filter((key) =>
        key.startsWith(PERSONALIZATION_KEY_PREFIX),
      ),
    );
    for (const prefix of orderSourceObjectPrefixes(orderId)) {
      for (const key of await this.storage.listObjectKeys(prefix)) {
        keys.add(key);
      }
    }
    for (const key of keys) {
      await this.storage.deleteObject(key);
    }
    return this.repository.completePurge(orderId, now, keys.size);
  }
}
