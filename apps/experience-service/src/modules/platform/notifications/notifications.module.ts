import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { AssetsModule } from '../assets/assets.module';
import { EmailAttachments } from './application/email-attachments';
import {
  InboxSignals,
  NOTIFICATION_REALTIME_PUBLISHER,
  type NotificationRealtimePublisher,
} from './application/inbox-signals';
import { InboxUseCases } from './application/inbox.use-cases';
import {
  NOTIFICATION_EMAIL_QUEUE,
  NOTIFICATION_EMAIL_WAKEUP,
} from './application/notification-email.queue';
import {
  NOTIFICATION_EMAIL_SENDER,
  type NotificationEmailSender,
} from './application/notification-email.sender';
import { NOTIFICATION_RECIPIENTS } from './application/notification-recipients.port';
import { NOTIFICATION_REPOSITORY } from './application/notification.repository';
import { SendNotificationUseCase } from './application/send-notification.use-case';
import { SendPendingEmailsUseCase } from './application/send-pending-emails.use-case';
import { SendTestNotificationUseCase } from './application/send-test-notification.use-case';
import { IamNotificationRecipients } from './infrastructure/iam-notification-recipients.adapter';
import { NotificationEmailScheduler } from './infrastructure/notification-email.scheduler';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository';
import {
  RedisNotificationRealtimePublisher,
  UnconfiguredNotificationRealtimePublisher,
} from './infrastructure/redis-notification-realtime.publisher';
import {
  ResendNotificationEmailSender,
  UnconfiguredNotificationEmailSender,
} from './infrastructure/resend-notification-email.sender';
import { NotificationGrpcController } from './presentation/notification.grpc.controller';

function createEmailSender(config: ConfigService): NotificationEmailSender {
  const apiKey = config.get<string>('experience.resendApiKey');
  const from = config.get<string>('experience.emailFrom');
  const webBaseUrl = config.get<string>('experience.notificationWebBaseUrl');
  if (!apiKey || !from || !webBaseUrl || !config.get('experience.iamGrpcUrl')) {
    new Logger('NotificationEmail').warn(
      'No notification emails: set EXPERIENCE_RESEND_API_KEY, EXPERIENCE_EMAIL_FROM, EXPERIENCE_NOTIFICATION_WEB_BASE_URL and IAM_GRPC_URL',
    );
    return new UnconfiguredNotificationEmailSender();
  }
  return new ResendNotificationEmailSender({
    apiKey,
    from,
    webBaseUrl,
    templateId: config.getOrThrow<string>('experience.notificationTemplateId'),
  });
}

function createRealtimePublisher(
  config: ConfigService,
): NotificationRealtimePublisher {
  const queueRedis = config.get<QueueRedisEnv>('experience.knowledgeQueue');
  if (queueRedis === undefined) {
    new Logger('NotificationRealtime').warn(
      'QUEUE_REDIS_* is not set: the inbox does not update live',
    );
    return new UnconfiguredNotificationRealtimePublisher();
  }
  return new RedisNotificationRealtimePublisher(queueRedis);
}

/** `platform.notifications`: the inbox, sending a notice, and its email. */
@Module({
  imports: [IamGrpcModule, AssetsModule],
  controllers: [NotificationGrpcController],
  providers: [
    PrismaNotificationRepository,
    {
      provide: NOTIFICATION_REPOSITORY,
      useExisting: PrismaNotificationRepository,
    },
    {
      provide: NOTIFICATION_EMAIL_QUEUE,
      useExisting: PrismaNotificationRepository,
    },
    { provide: NOTIFICATION_RECIPIENTS, useClass: IamNotificationRecipients },
    {
      provide: NOTIFICATION_EMAIL_SENDER,
      inject: [ConfigService],
      useFactory: createEmailSender,
    },
    {
      provide: NOTIFICATION_REALTIME_PUBLISHER,
      inject: [ConfigService],
      useFactory: createRealtimePublisher,
    },
    NotificationEmailScheduler,
    {
      provide: NOTIFICATION_EMAIL_WAKEUP,
      useExisting: NotificationEmailScheduler,
    },
    EmailAttachments,
    InboxSignals,
    InboxUseCases,
    SendNotificationUseCase,
    SendPendingEmailsUseCase,
    SendTestNotificationUseCase,
  ],
  exports: [SendNotificationUseCase],
})
export class NotificationsModule {}
