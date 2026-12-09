import type {
  NotificationRealtimeEvent,
  NotificationRealtimeMessage,
  NotificationRealtimeRecipient,
} from '@app/contracts';

/** The inbox owner an event is addressed to (stored recipient or verified actor). */
export interface InboxOwner {
  readonly userId?: string;
  readonly customerIdentityId?: string;
}

/**
 * Builds the realtime inbox signals. They are written to the outbox (PUBLISH_CREATED /
 * PUBLISH_STATE) in the transaction of the change and published by the dispatcher, so a signal is
 * never lost on a Redis outage nor sent for a change that rolled back. Undefined when the owner has
 * no id (nobody can receive it).
 */
export const notificationSignals = {
  created(
    owner: InboxOwner,
    notification: {
      readonly id: string;
      readonly notificationType: string;
      readonly title: string;
      readonly createdAt: Date;
    },
  ): NotificationRealtimeMessage | undefined {
    return message(
      owner,
      {
        type: 'notification.created',
        data: {
          notificationId: notification.id,
          notificationType: notification.notificationType,
          title: notification.title,
          createdAt: notification.createdAt.toISOString(),
        },
      },
      notification.createdAt,
    );
  },

  read(
    owner: InboxOwner,
    notificationId: string,
    readAt: Date,
  ): NotificationRealtimeMessage | undefined {
    return message(
      owner,
      {
        type: 'notification.read',
        data: { notificationId, readAt: readAt.toISOString() },
      },
      readAt,
    );
  },

  unread(
    owner: InboxOwner,
    notificationId: string,
    occurredAt: Date,
  ): NotificationRealtimeMessage | undefined {
    return message(
      owner,
      { type: 'notification.unread', data: { notificationId } },
      occurredAt,
    );
  },

  readAll(
    owner: InboxOwner,
    readAt: Date,
    markedCount: number,
  ): NotificationRealtimeMessage | undefined {
    return message(
      owner,
      {
        type: 'notification.read_all',
        data: { readAt: readAt.toISOString(), markedCount },
      },
      readAt,
    );
  },

  deleted(
    owner: InboxOwner,
    notificationId: string,
    occurredAt: Date,
  ): NotificationRealtimeMessage | undefined {
    return message(
      owner,
      { type: 'notification.deleted', data: { notificationId } },
      occurredAt,
    );
  },
};

function message(
  owner: InboxOwner,
  event: NotificationRealtimeEvent,
  occurredAt: Date,
): NotificationRealtimeMessage | undefined {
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
    return undefined;
  }
  return {
    ...event,
    version: 1,
    recipient,
    occurredAt: occurredAt.toISOString(),
  };
}
