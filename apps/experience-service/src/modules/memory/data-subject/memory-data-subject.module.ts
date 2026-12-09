import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { ExperienceObjectStoreModule } from '../../shared/experience-object-store/experience-object-store.module';
import { MEMORY_DATA_SUBJECT } from './application/memory-data-subject.port';
import { PrismaMemoryDataSubjectAdapter } from './infrastructure/prisma-memory-data-subject.adapter';

/** DATA-01 (WP-C3): memory export and erasure for one owner, used by platform data-rights. */
@Module({
  imports: [PrismaModule, ExperienceObjectStoreModule],
  providers: [
    { provide: MEMORY_DATA_SUBJECT, useClass: PrismaMemoryDataSubjectAdapter },
  ],
  exports: [MEMORY_DATA_SUBJECT],
})
export class MemoryDataSubjectModule {}
