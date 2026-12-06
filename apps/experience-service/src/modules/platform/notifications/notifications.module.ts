import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import {
  NOTIFICATION_EMAIL_SENDER_PORT,
  type NotificationEmailSenderPort,
} from './application/email-sender.port';
import { EnqueueNotificationUseCase } from './application/enqueue-notification.use-case';
import {
  IN_APP_NOTIFICATIONS,
  InAppNotificationsUseCases,
} from './application/in-app-notifications.use-cases';
import {
  NOTIFICATION_CONFIG,
  type NotificationConfig,
} from './application/notification.config';
import {
  NOTIFICATION_QUEUE_PORT,
  type NotificationQueuePort,
} from './application/notification-queue.port';
import { NOTIFICATION_REPOSITORY } from './application/notification.repository';
import { ProcessNotificationDeliveryUseCase } from './application/process-notification-delivery.use-case';
import { SweepPendingNotificationsUseCase } from './application/sweep-pending-notifications.use-case';
import {
  BullMqNotificationQueue,
  UnconfiguredNotificationQueue,
} from './infrastructure/bullmq-notification.queue';
import { NotificationDeliveryWorker } from './infrastructure/notification-delivery.worker';
import { NotificationSweeperScheduler } from './infrastructure/notification-sweeper.scheduler';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository';
import {
  ResendNotificationEmailAdapter,
  UnconfiguredNotificationEmailAdapter,
} from './infrastructure/resend-notification-email.adapter';
import { NotificationGrpcController } from './presentation/notification.grpc.controller';

/**
 * Internal email notifications (backlog 3.11, phase 1). Everything is optional configuration:
 * without EXPERIENCE_RESEND_API_KEY / EXPERIENCE_EMAIL_FROM rows are marked FAILED
 * (EMAIL_NOT_CONFIGURED); without QUEUE_REDIS_* rows stay PENDING and no worker runs.
 */
@Module({
  imports: [PrismaModule],
  controllers: [NotificationGrpcController],
  providers: [
    EnqueueNotificationUseCase,
    InAppNotificationsUseCases,
    { provide: IN_APP_NOTIFICATIONS, useExisting: NOTIFICATION_REPOSITORY },
    ProcessNotificationDeliveryUseCase,
    SweepPendingNotificationsUseCase,
    NotificationDeliveryWorker,
    NotificationSweeperScheduler,
    {
      provide: NOTIFICATION_REPOSITORY,
      useClass: PrismaNotificationRepository,
    },
    {
      provide: NOTIFICATION_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService): NotificationConfig => ({
        webBaseUrl: config.get<string>('experience.notificationWebBaseUrl'),
      }),
    },
    {
      provide: NOTIFICATION_QUEUE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): NotificationQueuePort => {
        const queueRedis = config.get<QueueRedisEnv>(
          'experience.knowledgeQueue',
        );
        if (queueRedis === undefined) {
          new Logger('Notifications').warn(
            'QUEUE_REDIS_* is not set: notifications will stay PENDING',
          );
          return new UnconfiguredNotificationQueue();
        }
        return new BullMqNotificationQueue(queueRedis);
      },
    },
    {
      provide: NOTIFICATION_EMAIL_SENDER_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): NotificationEmailSenderPort => {
        const apiKey = config.get<string>('experience.resendApiKey');
        const from = config.get<string>('experience.emailFrom');
        if (apiKey === undefined || from === undefined) {
          new Logger('Notifications').warn(
            'EXPERIENCE_RESEND_API_KEY / EXPERIENCE_EMAIL_FROM is not set: notification emails will be marked FAILED',
          );
          return new UnconfiguredNotificationEmailAdapter();
        }
        return new ResendNotificationEmailAdapter(from, apiKey);
      },
    },
  ],
  exports: [EnqueueNotificationUseCase],
})
export class NotificationsModule {}
