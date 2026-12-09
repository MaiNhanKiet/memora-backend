import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { PrismaModule } from '../../../persistence/prisma/prisma.module';
import { DispatchNotificationOutboxUseCase } from './application/dispatch-notification-outbox.use-case';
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
  NOTIFICATION_OUTBOX_REPOSITORY,
  NotificationOutboxWakeup,
} from './application/notification-outbox';
import {
  NOTIFICATION_PUSH_QUEUE_PORT,
  NOTIFICATION_PUSH_SENDER_PORT,
  type PushSenderPort,
} from './application/notification-push.port';
import {
  NOTIFICATION_QUEUE_PORT,
  type NotificationQueuePort,
} from './application/notification-queue.port';
import {
  NOTIFICATION_REALTIME_PUBLISHER,
  type NotificationRealtimePublisherPort,
} from './application/notification-realtime.port';
import { NOTIFICATION_RETENTION_POLICY } from './application/notification-retention.port';
import { NOTIFICATION_REPOSITORY } from './application/notification.repository';
import { ProcessNotificationDeliveryUseCase } from './application/process-notification-delivery.use-case';
import { ProcessPushDeliveryUseCase } from './application/process-push-delivery.use-case';
import { PurgeExpiredNotificationsUseCase } from './application/purge-expired-notifications.use-case';
import {
  PUSH_DEVICE_REPOSITORY,
  PushDevicesUseCases,
} from './application/push-devices.use-cases';
import { SweepPendingNotificationsUseCase } from './application/sweep-pending-notifications.use-case';
import {
  BullMqNotificationQueue,
  PUSH_QUEUE_SPEC,
  UnconfiguredNotificationQueue,
} from './infrastructure/bullmq-notification.queue';
import { ConfiguredNotificationRetentionPolicy } from './infrastructure/configured-notification-retention.policy';
import {
  DisabledPushSender,
  FirebasePushSender,
  resolvePushSettings,
} from './infrastructure/firebase-push.sender';
import { SystemConfigurationsModule } from '../configurations/system-configurations.module';
import { NotificationDeliveryWorker } from './infrastructure/notification-delivery.worker';
import { NotificationOutboxScheduler } from './infrastructure/notification-outbox.scheduler';
import { NotificationPushWorker } from './infrastructure/notification-push.worker';
import { NotificationRetentionScheduler } from './infrastructure/notification-retention.scheduler';
import { NotificationSweeperScheduler } from './infrastructure/notification-sweeper.scheduler';
import { PrismaNotificationOutboxRepository } from './infrastructure/prisma-notification-outbox.repository';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository';
import { PrismaPushDeviceRepository } from './infrastructure/prisma-push-device.repository';
import {
  RedisNotificationRealtimePublisher,
  UnconfiguredNotificationRealtimePublisher,
} from './infrastructure/redis-notification-realtime.publisher';
import {
  ResendNotificationEmailAdapter,
  UnconfiguredNotificationEmailAdapter,
} from './infrastructure/resend-notification-email.adapter';
import { NotificationGrpcController } from './presentation/notification.grpc.controller';

/** FCM service account file, when push is enabled (see NotificationConfig.pushEnabled). */
const NOTIFICATION_PUSH_SETTINGS = Symbol('NOTIFICATION_PUSH_SETTINGS');

/**
 * Notification inbox + deliveries (backlog 3.11; plan notification-realtime-push phases 1-4).
 * Every write records its side effects in platform.notification_outbox in the same transaction;
 * the dispatcher publishes realtime signals and queues email / push jobs.
 * Everything is optional configuration: without EXPERIENCE_RESEND_API_KEY / EXPERIENCE_EMAIL_FROM
 * EMAIL deliveries are marked FAILED (EMAIL_NOT_CONFIGURED); without QUEUE_REDIS_* email outbox
 * rows stay PENDING, no worker runs and realtime signals are dropped (the inbox still reads
 * through REST); without PUSH_ENABLED and a readable FIREBASE_SERVICE_ACCOUNT_FILE no PUSH
 * delivery is created and Firebase is never initialised.
 */
@Module({
  imports: [PrismaModule, SystemConfigurationsModule],
  controllers: [NotificationGrpcController],
  providers: [
    EnqueueNotificationUseCase,
    InAppNotificationsUseCases,
    PushDevicesUseCases,
    { provide: IN_APP_NOTIFICATIONS, useExisting: NOTIFICATION_REPOSITORY },
    ProcessNotificationDeliveryUseCase,
    ProcessPushDeliveryUseCase,
    SweepPendingNotificationsUseCase,
    PurgeExpiredNotificationsUseCase,
    DispatchNotificationOutboxUseCase,
    NotificationOutboxWakeup,
    NotificationDeliveryWorker,
    NotificationPushWorker,
    NotificationSweeperScheduler,
    NotificationRetentionScheduler,
    NotificationOutboxScheduler,
    {
      provide: NOTIFICATION_REPOSITORY,
      useClass: PrismaNotificationRepository,
    },
    {
      provide: NOTIFICATION_OUTBOX_REPOSITORY,
      useClass: PrismaNotificationOutboxRepository,
    },
    {
      provide: PUSH_DEVICE_REPOSITORY,
      useClass: PrismaPushDeviceRepository,
    },
    {
      provide: NOTIFICATION_RETENTION_POLICY,
      useClass: ConfiguredNotificationRetentionPolicy,
    },
    {
      provide: NOTIFICATION_PUSH_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => resolvePushSettings(config),
    },
    {
      provide: NOTIFICATION_CONFIG,
      inject: [ConfigService, NOTIFICATION_PUSH_SETTINGS],
      useFactory: (
        config: ConfigService,
        push: ReturnType<typeof resolvePushSettings>,
      ): NotificationConfig => ({
        webBaseUrl: config.get<string>('experience.notificationWebBaseUrl'),
        pushEnabled: push.enabled,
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
      provide: NOTIFICATION_PUSH_QUEUE_PORT,
      inject: [ConfigService, NOTIFICATION_PUSH_SETTINGS],
      useFactory: (
        config: ConfigService,
        push: ReturnType<typeof resolvePushSettings>,
      ): NotificationQueuePort => {
        const queueRedis = config.get<QueueRedisEnv>(
          'experience.knowledgeQueue',
        );
        return push.enabled && queueRedis !== undefined
          ? new BullMqNotificationQueue(queueRedis, PUSH_QUEUE_SPEC)
          : new UnconfiguredNotificationQueue();
      },
    },
    {
      provide: NOTIFICATION_PUSH_SENDER_PORT,
      inject: [NOTIFICATION_PUSH_SETTINGS],
      useFactory: (
        push: ReturnType<typeof resolvePushSettings>,
      ): PushSenderPort =>
        push.enabled && push.serviceAccountFile !== undefined
          ? new FirebasePushSender(push.serviceAccountFile)
          : new DisabledPushSender(),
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
