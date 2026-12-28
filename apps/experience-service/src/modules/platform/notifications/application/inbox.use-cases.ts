import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  requireUserActor,
  type VerifiedActorWire,
} from '@app/common';
import {
  OWN_NOTIFICATION_STATUS_FILTERS,
  type CountOwnUnreadNotificationsRequest,
  type CountOwnUnreadNotificationsResponse,
  type InAppNotification,
  type ListOwnNotificationsRequest,
  type ListOwnNotificationsResponse,
  type MarkAllOwnNotificationsReadRequest,
  type MarkAllOwnNotificationsReadResponse,
  type OwnNotificationRequest,
  type OwnNotificationStatusFilter,
} from '@app/contracts';
import {
  decodeInboxCursor,
  encodeInboxCursor,
  type InboxCursor,
} from '../domain/inbox-cursor';
import { InboxSignals } from './inbox-signals';
import {
  NOTIFICATION_REPOSITORY,
  type NotificationRepository,
  type StoredNotification,
} from './notification.repository';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_OFFSET = 2_147_483_647;

/** The inbox of the signed-in user. Somebody else's notification id reads as not found. */
@Injectable()
export class InboxUseCases {
  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly notifications: NotificationRepository,
    private readonly signals: InboxSignals,
  ) {}

  /** `page` 0: cursor paging. `page` from 1: offset paging, kept for the shipper app. */
  async list(
    request: ListOwnNotificationsRequest,
  ): Promise<ListOwnNotificationsResponse> {
    const userId = ownerId(request.actor);
    const status = statusFilter(request.status, request.unreadOnly === true);
    const limit = request.limit || DEFAULT_LIMIT;
    const page = request.page ?? 0;
    if (
      !isIntegerBetween(limit, 1, MAX_LIMIT) ||
      !isIntegerBetween(page, 0, MAX_OFFSET / limit)
    ) {
      throw new BadRequestException('Invalid notifications pagination');
    }
    const cursor = request.cursor?.trim() || undefined;
    const unreadCount = await this.notifications.countUnread(userId);

    if (page > 0 && cursor === undefined) {
      const { items, total } = await this.notifications.listPage(userId, {
        page,
        limit,
        status,
      });
      return { items: items.map(toInboxItem), total, unreadCount };
    }

    const { items, hasMore } = await this.notifications.listAfter(userId, {
      after: cursor === undefined ? undefined : requireCursor(cursor),
      limit,
      status,
    });
    const last = items.at(-1);
    return {
      items: items.map(toInboxItem),
      total: 0,
      unreadCount,
      ...(hasMore &&
        last !== undefined && { nextCursor: encodeInboxCursor(last) }),
    };
  }

  async countUnread(
    request: CountOwnUnreadNotificationsRequest,
  ): Promise<CountOwnUnreadNotificationsResponse> {
    return {
      unreadCount: await this.notifications.countUnread(ownerId(request.actor)),
    };
  }

  async get(request: OwnNotificationRequest): Promise<InAppNotification> {
    const notice = await this.notifications.findOwn(
      ownerId(request.actor),
      requireId(request.notificationId),
    );
    if (notice === undefined) throw notFound();
    return toInboxItem(notice);
  }

  /** A repeat keeps the first `readAt` and sends no signal. */
  async markRead(request: OwnNotificationRequest): Promise<InAppNotification> {
    const userId = ownerId(request.actor);
    const now = new Date();
    const change = await this.notifications.setRead(
      userId,
      requireId(request.notificationId),
      now,
    );
    if (change === undefined) throw notFound();
    if (change.changed) {
      this.signals.send(
        userId,
        {
          type: 'notification.read',
          data: { notificationId: change.item.id, readAt: now.toISOString() },
        },
        now,
      );
    }
    return toInboxItem(change.item);
  }

  async markUnread(
    request: OwnNotificationRequest,
  ): Promise<InAppNotification> {
    const userId = ownerId(request.actor);
    const change = await this.notifications.setRead(
      userId,
      requireId(request.notificationId),
      null,
    );
    if (change === undefined) throw notFound();
    if (change.changed) {
      this.signals.send(
        userId,
        {
          type: 'notification.unread',
          data: { notificationId: change.item.id },
        },
        new Date(),
      );
    }
    return toInboxItem(change.item);
  }

  async markAllRead(
    request: MarkAllOwnNotificationsReadRequest,
  ): Promise<MarkAllOwnNotificationsReadResponse> {
    const userId = ownerId(request.actor);
    const now = new Date();
    const markedCount = await this.notifications.markAllRead(userId, now);
    if (markedCount > 0) {
      this.signals.send(
        userId,
        {
          type: 'notification.read_all',
          data: { readAt: now.toISOString(), markedCount },
        },
        now,
      );
    }
    return { markedCount };
  }
}

function ownerId(actor: VerifiedActorWire | undefined): string {
  return requireUserActor(parseVerifiedActor(actor)).userId;
}

function notFound(): NotFoundException {
  return new NotFoundException('Notification not found');
}

function requireId(value: string): string {
  if (!isUUID(value)) throw new BadRequestException('Invalid notification ID');
  return value.toLowerCase();
}

function requireCursor(value: string): InboxCursor {
  const cursor = decodeInboxCursor(value);
  if (cursor === undefined) {
    throw new BadRequestException('Invalid notifications cursor');
  }
  return cursor;
}

function statusFilter(
  value: string | undefined,
  unreadOnly: boolean,
): OwnNotificationStatusFilter | undefined {
  const status = value?.trim() || undefined;
  if (status === undefined) return unreadOnly ? 'unread' : undefined;
  const known = OWN_NOTIFICATION_STATUS_FILTERS.find((item) => item === status);
  if (known === undefined || (unreadOnly && known !== 'unread')) {
    throw new BadRequestException('Invalid notifications status filter');
  }
  return known;
}

function isIntegerBetween(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function toInboxItem(notice: StoredNotification): InAppNotification {
  return {
    notificationId: notice.id,
    notificationType: notice.notificationType,
    title: notice.title,
    body: notice.body,
    ...(notice.actionPath !== undefined && { actionPath: notice.actionPath }),
    createdAt: notice.createdAt.toISOString(),
    ...(notice.readAt !== undefined && {
      readAt: notice.readAt.toISOString(),
    }),
  };
}
