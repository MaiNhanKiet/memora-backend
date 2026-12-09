import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  NotificationRealtimeEvent,
  NotificationRealtimeRecipient,
} from '@app/contracts';
import {
  NOTIFICATION_REALTIME_PUBLISHER,
  type NotificationRealtimePublisherPort,
} from './notification-realtime.port';

/** The inbox owner an event is addressed to (stored recipient or verified actor). */
export interface InboxOwner {
  readonly userId?: string;
  readonly customerIdentityId?: string;
}

/**
 * Builds and publishes realtime signals after a committed write. Never throws and never delays
 * the RPC: a lost signal is recovered by the client through REST (`resync`, reload).
 */
@Injectable()
export class NotificationRealtimeSignals {
  private readonly logger = new Logger(NotificationRealtimeSignals.name);

  constructor(
    @Inject(NOTIFICATION_REALTIME_PUBLISHER)
    private readonly publisher: NotificationRealtimePublisherPort,
  ) {}

  created(
    owner: InboxOwner,
    notification: {
      readonly id: string;
      readonly notificationType: string;
      readonly title: string;
      readonly createdAt: Date;
    },
  ): void {
    this.emit(owner, {
      type: 'notification.created',
      data: {
        notificationId: notification.id,
        notificationType: notification.notificationType,
        title: notification.title,
        createdAt: notification.createdAt.toISOString(),
      },
    });
  }

  read(owner: InboxOwner, notificationId: string, readAt: Date): void {
    this.emit(owner, {
      type: 'notification.read',
      data: { notificationId, readAt: readAt.toISOString() },
    });
  }

  unread(owner: InboxOwner, notificationId: string): void {
    this.emit(owner, {
      type: 'notification.unread',
      data: { notificationId },
    });
  }

  readAll(owner: InboxOwner, readAt: Date, markedCount: number): void {
    this.emit(owner, {
      type: 'notification.read_all',
      data: { readAt: readAt.toISOString(), markedCount },
    });
  }

  deleted(owner: InboxOwner, notificationId: string): void {
    this.emit(owner, {
      type: 'notification.deleted',
      data: { notificationId },
    });
  }

  private emit(owner: InboxOwner, event: NotificationRealtimeEvent): void {
    if (!this.publisher.available) {
      return;
    }
    const recipient: NotificationRealtimeRecipient = {
      ...(owner.userId !== undefined && { userId: owner.userId }),
      ...(owner.customerIdentityId !== undefined && {
        customerIdentityId: owner.customerIdentityId,
      }),
    };
    if (
      recipient.userId === undefined &&
      recipient.customerIdentityId === undefined
    ) {
      return;
    }
    this.publisher
      .publish({
        ...event,
        version: 1,
        recipient,
        occurredAt: new Date().toISOString(),
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `Realtime ${event.type} not published: ${
            error instanceof Error ? error.name : 'unknown error'
          }`,
        );
      });
  }
}
