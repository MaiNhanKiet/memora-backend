import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  NotificationRealtimeEvent,
  NotificationRealtimeMessage,
} from '@app/contracts';
import type { StoredNotification } from './notification.repository';

export const NOTIFICATION_REALTIME_PUBLISHER = Symbol(
  'NOTIFICATION_REALTIME_PUBLISHER',
);

export interface NotificationRealtimePublisher {
  publish(message: NotificationRealtimeMessage): Promise<void>;
}

/**
 * Tells the open pages of a user that their inbox changed. Only a hint, sent after the write: a
 * lost one is made up for by the next read, so it never fails the request.
 */
@Injectable()
export class InboxSignals {
  private readonly logger = new Logger(InboxSignals.name);

  constructor(
    @Inject(NOTIFICATION_REALTIME_PUBLISHER)
    private readonly publisher: NotificationRealtimePublisher,
  ) {}

  created(notice: StoredNotification): void {
    this.send(
      notice.userId,
      {
        type: 'notification.created',
        data: {
          notificationId: notice.id,
          notificationType: notice.notificationType,
          title: notice.title,
          createdAt: notice.createdAt.toISOString(),
        },
      },
      notice.createdAt,
    );
  }

  send(
    userId: string,
    event: NotificationRealtimeEvent,
    occurredAt: Date,
  ): void {
    this.publisher
      .publish({
        ...event,
        version: 2,
        userId,
        occurredAt: occurredAt.toISOString(),
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `Inbox signal ${event.type} not sent (${error instanceof Error ? error.name : 'unknown'})`,
        );
      });
  }
}
