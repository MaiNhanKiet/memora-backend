import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  knowledgeGrpcClientOptions,
  KnowledgeGrpcClient,
} from './clients/knowledge-grpc.client';
import { ConsultationModule } from './consultation/consultation.module';
import { KnowledgeAdminController } from './knowledge-admin/controllers/knowledge-admin.controller';
import { UploaderNames } from './knowledge-admin/uploader-names';
import { StoreQuestionsController } from './store-questions/controllers/store-questions.controller';
import { StoreQuestionPeople } from './store-questions/people';
import { AssetsModule } from './assets/assets.module';
import { AuditModule } from './audit/audit.module';
import { SettingsModule } from './settings/settings.module';
import {
  experienceNotificationClientOptions,
  NotificationGrpcClient,
} from './clients/notification-grpc.client';
import { AdminNotificationsController } from './notifications/controllers/admin-notifications.controller';
import { NotificationsController } from './notifications/controllers/notifications.controller';
import { NotificationRealtimeSubscriber } from './notifications/sse/notification-realtime.subscriber';
import { NotificationStreamController } from './notifications/sse/notification-stream.controller';
import { NotificationStreamService } from './notifications/sse/notification-stream.service';
import { IamClientsModule } from '../iam/clients/iam-clients.module';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      knowledgeGrpcClientOptions(),
      experienceNotificationClientOptions(),
    ]),
    ConsultationModule,
    AssetsModule,
    AuditModule,
    SettingsModule,
  ],
  controllers: [
    KnowledgeAdminController,
    StoreQuestionsController,
    // Before NotificationsController: `stream` must not match `:notificationId`.
    NotificationStreamController,
    NotificationsController,
    AdminNotificationsController,
  ],
  providers: [
    KnowledgeGrpcClient,
    UploaderNames,
    StoreQuestionPeople,
    NotificationGrpcClient,
    NotificationRealtimeSubscriber,
    NotificationStreamService,
  ],
  exports: [KnowledgeGrpcClient, ConsultationModule],
})
export class PlatformModule {}
