import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ObjectStorageModule } from '../shared/object-storage/object-storage.module';
import { DeleteRetainedArtworkUseCase } from './application/delete-retained-artwork.use-case';
import { ErasePersonalizationDataUseCase } from './application/erase-personalization-data.use-case';
import { ExportDataSubjectUseCase } from './application/export-data-subject.use-case';
import { PERSONALIZATION_DATA_RIGHTS_REPOSITORY } from './application/personalization-data-rights.repository';
import { ARTWORK_RETENTION_QUEUE } from './data-rights.constants';
import { ArtworkRetentionWorker } from './infrastructure/artwork-retention.worker';
import { PrismaPersonalizationDataRightsRepository } from './infrastructure/prisma-personalization-data-rights.repository';
import { PersonalizationDataRightsGrpcController } from './presentation/personalization-data-rights.grpc.controller';

/**
 * DATA-01 (WP-C3): Operations part of the data-rights execution (export of the customer's
 * personalization and claim data, erasure of personalization source data of locked rings) and the
 * hourly deletion of the locked artwork after the warranty. The BullMQ root connection is
 * registered once by SourceProcessingModule (global).
 */
@Module({
  imports: [
    BullModule.registerQueue({ name: ARTWORK_RETENTION_QUEUE }),
    ObjectStorageModule,
  ],
  controllers: [PersonalizationDataRightsGrpcController],
  providers: [
    ExportDataSubjectUseCase,
    ErasePersonalizationDataUseCase,
    DeleteRetainedArtworkUseCase,
    ArtworkRetentionWorker,
    {
      provide: PERSONALIZATION_DATA_RIGHTS_REPOSITORY,
      useClass: PrismaPersonalizationDataRightsRepository,
    },
  ],
})
export class PersonalizationDataRightsModule {}
