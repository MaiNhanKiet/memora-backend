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
import {
  NOTIFICATION_REALTIME_PUBLISHER,
  type NotificationRealtimePublisherPort,
} from './application/notification-realtime.port';
import { NotificationRealtimeSignals } from './application/notification-realtime-signals';
import { NOTIFICATION_RETENTION_POLICY } from './application/notification-retention.port';
import { NOTIFICATION_REPOSITORY } from './application/notification.repository';
import { ProcessNotificationDeliveryUseCase } from './application/process-notification-delivery.use-case';
import { PurgeExpiredNotificationsUseCase } from './application/purge-expired-notifications.use-case';
import { SweepPendingNotificationsUseCase } from './application/sweep-pending-notifications.use-case';
import {
  BullMqNotificationQueue,
  UnconfiguredNotificationQueue,
} from './infrastructure/bullmq-notification.queue';
import { ConfiguredNotificationRetentionPolicy } from './infrastructure/configured-notification-retention.policy';
import { SystemConfigurationsModule } from '../configurations/system-configurations.module';
import { NotificationDeliveryWorker } from './infrastructure/notification-delivery.worker';
import { NotificationRetentionScheduler } from './infrastructure/notification-retention.scheduler';
import { NotificationSweeperScheduler } from './infrastructure/notification-sweeper.scheduler';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository';
import {
  RedisNotificationRealtimePublisher,
  UnconfiguredNotificationRealtimePublisher,
} from './infrastructure/redis-notification-realtime.publisher';
import {
  ResendNotificationEmailAdapter,
  UnconfiguredNotificationEmailAdapter,
} from './infrastructure/resend-notification-email.adapter';
import { NotificationGrpcController } from './presentation/notification.grpc.controller';

/**
 * Notification inbox + deliveries (backlog 3.11; plan notification-realtime-push phases 1-2).
 * Everything is optional configuration: without EXPERIENCE_RESEND_API_KEY / EXPERIENCE_EMAIL_FROM
 * EMAIL deliveries are marked FAILED (EMAIL_NOT_CONFIGURED); without QUEUE_REDIS_* deliveries stay
 * PENDING, no worker runs and realtime signals are dropped (the inbox still reads through REST).
 */
@Module({
  imports: [PrismaModule, SystemConfigurationsModule],
  controllers: [NotificationGrpcController],
  providers: [
    EnqueueNotificationUseCase,
    InAppNotificationsUseCases,
    { provide: IN_APP_NOTIFICATIONS, useExisting: NOTIFICATION_REPOSITORY },
    ProcessNotificationDeliveryUseCase,
    SweepPendingNotificationsUseCase,
    PurgeExpiredNotificationsUseCase,
    NotificationRealtimeSignals,
    NotificationDeliveryWorker,
    NotificationSweeperScheduler,
    NotificationRetentionScheduler,
    {
      provide: NOTIFICATION_REPOSITORY,
      useClass: PrismaNotificationRepository,
    },
    {
      provide: NOTIFICATION_RETENTION_POLICY,
      useClass: ConfiguredNotificationRetentionPolicy,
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
      provide: NOTIFICATION_REALTIME_PUBLISHER,
      inject: [ConfigService],
      useFactory: (
        config: ConfigService,
      ): NotificationRealtimePublisherPort => {
        const queueRedis = config.get<QueueRedisEnv>(
          'experience.knowledgeQueue',
        );
        return queueRedis === undefined
          ? new UnconfiguredNotificationRealtimePublisher()
          : new RedisNotificationRealtimePublisher(queueRedis);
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
