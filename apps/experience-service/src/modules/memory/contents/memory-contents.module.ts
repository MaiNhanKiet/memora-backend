import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { MemoryCardsModule } from '../cards/memory-cards.module';
import { MemoryPinUnlockModule } from '../shared/pin-unlock/memory-pin-unlock.module';
import { MemoryTemplatesModule } from '../templates/memory-templates.module';
import { MEMORY_CONTENT_ELIGIBILITY } from './application/memory-content-eligibility.port';
import { MEMORY_CONTENT_REPOSITORY } from './application/memory-content.repository';
import {
  InitiateMediaUploadUseCase,
  ListCardContentsUseCase,
  UpdateCardContentsUseCase,
} from './application/memory-content.use-cases';
import { SetCardTemplateUseCase } from './application/set-card-template.use-case';
import { CommerceMemoryContentEligibility } from './infrastructure/commerce-memory-content-eligibility.adapter';
import { PrismaMemoryContentRepository } from './infrastructure/prisma-memory-content.repository';
import { MemoryContentGrpcController } from './presentation/memory-content.grpc.controller';
import { MemoryStorageModule } from './memory-storage.module';

@Module({
  imports: [
    PrismaModule,
    MemoryCardsModule,
    MemoryPinUnlockModule,
    CommerceGrpcModule,
    MemoryStorageModule,
    MemoryTemplatesModule,
  ],
  controllers: [MemoryContentGrpcController],
  providers: [
    {
      provide: MEMORY_CONTENT_ELIGIBILITY,
      useClass: CommerceMemoryContentEligibility,
    },
    {
      provide: MEMORY_CONTENT_REPOSITORY,
      useClass: PrismaMemoryContentRepository,
    },
    ListCardContentsUseCase,
    UpdateCardContentsUseCase,
    InitiateMediaUploadUseCase,
    SetCardTemplateUseCase,
  ],
  exports: [MEMORY_CONTENT_REPOSITORY, MemoryStorageModule],
})
export class MemoryContentsModule {}
