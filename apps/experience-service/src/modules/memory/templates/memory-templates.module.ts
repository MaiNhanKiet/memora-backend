import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { OperationsGrpcModule } from '../../shared/operations-grpc/operations-grpc.module';
import { MemoryStorageModule } from '../contents/memory-storage.module';
import {
  ListActiveTemplatesUseCase,
  MemoryTemplateAdminUseCases,
} from './application/memory-template-admin.use-cases';
import { MemoryCardTemplateReader } from './application/memory-card-template.reader';
import { MEMORY_TEMPLATE_REPOSITORY } from './application/memory-template.repository';
import { PrismaMemoryTemplateRepository } from './infrastructure/prisma-memory-template.repository';
import { SIGNATURE_ARTWORK_SIGNER } from './application/signature-artwork-signer.port';
import { GrpcSignatureArtworkSigner } from './infrastructure/grpc-signature-artwork-signer.adapter';
import { MemoryTemplateGrpcController } from './presentation/memory-template.grpc.controller';

/** Digital Memory template catalog (docs/plans/archive/memory-templates.md). */
@Module({
  imports: [PrismaModule, MemoryStorageModule, OperationsGrpcModule],
  controllers: [MemoryTemplateGrpcController],
  providers: [
    {
      provide: MEMORY_TEMPLATE_REPOSITORY,
      useClass: PrismaMemoryTemplateRepository,
    },
    MemoryTemplateAdminUseCases,
    ListActiveTemplatesUseCase,
    MemoryCardTemplateReader,
    { provide: SIGNATURE_ARTWORK_SIGNER, useClass: GrpcSignatureArtworkSigner },
  ],
  exports: [MEMORY_TEMPLATE_REPOSITORY, MemoryCardTemplateReader],
})
export class MemoryTemplatesModule {}
