import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { MemoryStorageModule } from '../contents/memory-storage.module';
import {
  ListActiveTemplatesUseCase,
  MemoryTemplateAdminUseCases,
} from './application/memory-template-admin.use-cases';
import { MemoryCardTemplateReader } from './application/memory-card-template.reader';
import { MEMORY_TEMPLATE_REPOSITORY } from './application/memory-template.repository';
import { PrismaMemoryTemplateRepository } from './infrastructure/prisma-memory-template.repository';
import { MemoryTemplateGrpcController } from './presentation/memory-template.grpc.controller';

/** Digital Memory template catalog (docs/plans/archive/memory-templates.md). */
@Module({
  imports: [PrismaModule, MemoryStorageModule],
  controllers: [MemoryTemplateGrpcController],
  providers: [
    {
      provide: MEMORY_TEMPLATE_REPOSITORY,
      useClass: PrismaMemoryTemplateRepository,
    },
    MemoryTemplateAdminUseCases,
    ListActiveTemplatesUseCase,
    MemoryCardTemplateReader,
  ],
  exports: [MEMORY_TEMPLATE_REPOSITORY, MemoryCardTemplateReader],
})
export class MemoryTemplatesModule {}
