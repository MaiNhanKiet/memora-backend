import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  experienceKnowledgeGrpcClientOptions,
  KnowledgeGrpcClient,
} from './clients/knowledge-grpc.client';
import { ConsultationModule } from './consultation/consultation.module';
import { KnowledgeAdminController } from './knowledge-admin/controllers/knowledge-admin.controller';
import { SharingModule } from './sharing/sharing.module';
import { AuditModule } from './audit/audit.module';

@Module({
  imports: [
    ClientsModule.registerAsync([experienceKnowledgeGrpcClientOptions()]),
    ConsultationModule,
    SharingModule,
    AuditModule,
  ],
  controllers: [KnowledgeAdminController],
  providers: [KnowledgeGrpcClient],
  exports: [
    KnowledgeGrpcClient,
    ConsultationModule,
    SharingModule,
    AuditModule,
  ],
})
export class PlatformModule {}
