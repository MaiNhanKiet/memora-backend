import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { MemoryDataSubjectModule } from '../../memory/data-subject/memory-data-subject.module';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { ExperienceObjectStoreModule } from '../../shared/experience-object-store/experience-object-store.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { OperationsGrpcModule } from '../../shared/operations-grpc/operations-grpc.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  DATA_RIGHTS_QUEUE_PORT,
  type DataRightsQueuePort,
} from './application/data-rights-queue.port';
import { DATA_RIGHTS_REPOSITORY } from './application/data-rights.repository';
import { DataRightsUseCases } from './application/data-rights.use-cases';
import { DATA_SUBJECT_RECORDS } from './application/data-subject-records.port';
import { DeleteExpiredExportsUseCase } from './application/delete-expired-exports.use-case';
import { RunDataRightsExecutionUseCase } from './application/run-data-rights-execution.use-case';
import {
  BullMqDataRightsQueue,
  UnconfiguredDataRightsQueue,
} from './infrastructure/bullmq-data-rights.queue';
import { DataExportExpiryScheduler } from './infrastructure/data-export-expiry.scheduler';
import { DataRightsExecutionWorker } from './infrastructure/data-rights-execution.worker';
import { DataSubjectRecordsAdapter } from './infrastructure/data-subject-records.adapter';
import { PrismaDataRightsRepository } from './infrastructure/prisma-data-rights.repository';
import { DataRightsGrpcController } from './presentation/data-rights.grpc.controller';

/**
 * Data-rights requests (DATA-01). WP-C3: START runs the request in the background (BullMQ,
 * QUEUE_REDIS_*), calling IAM, Commerce and Operations for their data and the memory domain for
 * its own; the export archive lives 7 days in the Experience bucket.
 */
@Module({
  imports: [
    MemoryDataSubjectModule,
    NotificationsModule,
    ExperienceObjectStoreModule,
    IamGrpcModule,
    CommerceGrpcModule,
    OperationsGrpcModule,
  ],
  controllers: [DataRightsGrpcController],
  providers: [
    { provide: DATA_RIGHTS_REPOSITORY, useClass: PrismaDataRightsRepository },
    { provide: DATA_SUBJECT_RECORDS, useClass: DataSubjectRecordsAdapter },
    {
      provide: DATA_RIGHTS_QUEUE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): DataRightsQueuePort => {
        const queueRedis = config.get<QueueRedisEnv>(
          'experience.knowledgeQueue',
        );
        if (queueRedis === undefined) {
          new Logger('DataRights').warn(
            'QUEUE_REDIS_* is not set: data-rights START will answer 503',
          );
          return new UnconfiguredDataRightsQueue();
        }
        return new BullMqDataRightsQueue(queueRedis);
      },
    },
    DataRightsUseCases,
    RunDataRightsExecutionUseCase,
    DeleteExpiredExportsUseCase,
    DataRightsExecutionWorker,
    DataExportExpiryScheduler,
  ],
})
export class DataRightsModule {}
