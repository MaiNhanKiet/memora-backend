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
import {
  experienceNotificationClientOptions,
  NotificationGrpcClient,
} from './clients/notification-grpc.client';
import { NotificationsController } from './notifications/controllers/notifications.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([
      experienceKnowledgeGrpcClientOptions(),
      experienceNotificationClientOptions(),
    ]),
    ConsultationModule,
    SharingModule,
    AuditModule,
  ],
  controllers: [KnowledgeAdminController, NotificationsController],
  providers: [KnowledgeGrpcClient, NotificationGrpcClient],
  exports: [
    KnowledgeGrpcClient,
    ConsultationModule,
    SharingModule,
    AuditModule,
  ],
})
export class PlatformModule {}
