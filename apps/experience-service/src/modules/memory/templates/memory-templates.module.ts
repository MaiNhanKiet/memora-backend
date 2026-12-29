import { Module } from '@nestjs/common';
import { MemorySharedModule } from '../shared/memory-shared.module';
import { MemoryTemplatesUseCases } from './application/memory-templates.use-cases';
import { TEMPLATE_REPOSITORY } from './application/template.repository';
import { PrismaTemplateRepository } from './infrastructure/prisma-template.repository';
import { MemoryTemplateGrpcController } from './presentation/memory-template.grpc.controller';

@Module({
  imports: [MemorySharedModule],
  controllers: [MemoryTemplateGrpcController],
  providers: [
    MemoryTemplatesUseCases,
    { provide: TEMPLATE_REPOSITORY, useClass: PrismaTemplateRepository },
  ],
  exports: [TEMPLATE_REPOSITORY],
})
export class MemoryTemplatesModule {}
