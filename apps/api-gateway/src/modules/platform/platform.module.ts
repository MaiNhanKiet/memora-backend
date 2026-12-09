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
import { NotificationDevicesController } from './notifications/controllers/notification-devices.controller';
import { NotificationsController } from './notifications/controllers/notifications.controller';
import { NotificationRealtimeSubscriber } from './notifications/sse/notification-realtime.subscriber';
import { NotificationStreamController } from './notifications/sse/notification-stream.controller';
import { NotificationStreamService } from './notifications/sse/notification-stream.service';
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
    // Before NotificationsController: `stream` must not match `:notificationId`.
    NotificationStreamController,
    NotificationDevicesController,
    NotificationsController,
    DataRightsController,
  ],
  providers: [
    KnowledgeGrpcClient,
    NotificationGrpcClient,
    NotificationRealtimeSubscriber,
    NotificationStreamService,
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
