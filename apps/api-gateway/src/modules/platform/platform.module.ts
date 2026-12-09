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
import { SystemConfigurationsModule } from './system-configurations/system-configurations.module';
import {
  experienceNotificationClientOptions,
  NotificationGrpcClient,
} from './clients/notification-grpc.client';
import { NotificationsController } from './notifications/controllers/notifications.controller';
import {
  experienceDataRightsClientOptions,
  ExperienceDataRightsGrpcClient,
} from './clients/data-rights-grpc.client';
import { DataRightsController } from './data-rights/controllers/data-rights.controller';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      experienceKnowledgeGrpcClientOptions(),
      experienceNotificationClientOptions(),
      experienceDataRightsClientOptions(),
    ]),
    ConsultationModule,
    SharingModule,
    AuditModule,
    SystemConfigurationsModule,
  ],
  controllers: [
    KnowledgeAdminController,
    NotificationsController,
    DataRightsController,
  ],
  providers: [
    KnowledgeGrpcClient,
    NotificationGrpcClient,
    ExperienceDataRightsGrpcClient,
    IamGrpcPermissionResolver,
  ],
  exports: [
    KnowledgeGrpcClient,
    ConsultationModule,
    SharingModule,
    AuditModule,
  ],
})
export class PlatformModule {}
