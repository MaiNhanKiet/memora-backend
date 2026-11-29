import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  experienceKnowledgeGrpcClientOptions,
  KnowledgeGrpcClient,
} from './clients/knowledge-grpc.client';
import { ConsultationModule } from './consultation/consultation.module';
import { KnowledgeAdminController } from './knowledge-admin/controllers/knowledge-admin.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([experienceKnowledgeGrpcClientOptions()]),
    ConsultationModule,
  ],
  controllers: [KnowledgeAdminController],
  providers: [KnowledgeGrpcClient],
  exports: [KnowledgeGrpcClient, ConsultationModule],
})
export class PlatformModule {}
