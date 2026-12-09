import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ObjectStorageModule } from '../../shared/object-storage/object-storage.module';
import { ORDER_SOURCE_PURGE_REPOSITORY } from './application/order-source-purge.repository';
import { PurgeOrderSourcesUseCase } from './application/purge-order-sources.use-case';
import { OrderSourcePurgeWorker } from './infrastructure/order-source-purge.worker';
import { PrismaOrderSourcePurgeRepository } from './infrastructure/prisma-order-source-purge.repository';
import { ORDER_SOURCE_PURGE_QUEUE } from './source-retention.constants';

/**
 * C2: purge of an order's fingerprint / soundwave source data 30 days after a cancellation
 * before the Production Lock. The schedule is written by the fulfillment cancellation stop
 * (`stopOrderPersonalizationForCancellation`); this module only runs the purge job.
 * The BullMQ root connection is registered once by SourceProcessingModule (global).
 */
@Module({
  imports: [
    BullModule.registerQueue({ name: ORDER_SOURCE_PURGE_QUEUE }),
    ObjectStorageModule,
  ],
  providers: [
    PurgeOrderSourcesUseCase,
    OrderSourcePurgeWorker,
    {
      provide: ORDER_SOURCE_PURGE_REPOSITORY,
      useClass: PrismaOrderSourcePurgeRepository,
    },
  ],
})
export class SourceRetentionModule {}
