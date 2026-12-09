import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  OWN_NOTIFICATION_STATUS_FILTERS,
  SHIPPER_DELIVERY_CHANGE_TYPES,
  type AnnounceDeliveryTripRequest,
  type AnnounceDeliveryTripResponse,
  type AnnounceShipperDeliveryChangeRequest,
  type InAppNotification,
  type ListOwnNotificationsResponse,
  type OwnNotificationStatusFilter,
} from '@app/contracts';
import {
  decodeInboxCursor,
  encodeInboxCursor,
  type InboxCursor,
} from '../domain/notification-cursor';
import { INBOX_DEFAULT_LIMIT, INBOX_MAX_LIMIT } from './notification.constants';
import {
  NotificationRealtimeSignals,
  type InboxOwner,
} from './notification-realtime-signals';

export const IN_APP_NOTIFICATIONS = Symbol('IN_APP_NOTIFICATIONS');

/** Verified actor reading its own inbox: the user and, when linked, its customer identity. */
export interface InboxActor {
  readonly userId: string;
  readonly customerIdentityId: string | undefined;
}

/** An inbox item plus the stored recipient (for realtime signals). */
export interface InboxItem {
  readonly item: InAppNotification;
  readonly createdAt: Date;
  readonly recipient: InboxOwner;
}

export interface InboxChange {
  readonly item: InAppNotification;
  /** False on an idempotent repeat (nothing changed). */
  readonly changed: boolean;
}

export interface AnnouncedNotification extends AnnounceDeliveryTripResponse {
  /** Set only when this call created the notification (not on a repeat). */
  readonly created?: InboxItem;
}

export interface InAppNotificationsRepository {
  announceTrip(
    input: AnnounceDeliveryTripRequest,
  ): Promise<AnnouncedNotification>;
  announceShipperChange(
    input: AnnounceShipperDeliveryChangeRequest,
  ): Promise<AnnouncedNotification>;
  /** Deprecated offset paging (shipper app, one release). */
  listPage(
    actor: InboxActor,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly status: OwnNotificationStatusFilter | undefined;
    },
  ): Promise<ListOwnNotificationsResponse>;
  /** Newest first; `limit + 1` rows are read to know whether another page exists. */
  listAfter(
    actor: InboxActor,
    query: {
      readonly after: InboxCursor | undefined;
      readonly limit: number;
      readonly status: OwnNotificationStatusFilter | undefined;
    },
  ): Promise<{
    readonly items: readonly InboxItem[];
    readonly hasMore: boolean;
    readonly unreadCount: number;
  }>;
  countUnread(actor: InboxActor): Promise<number>;
  findOwn(
    actor: InboxActor,
    notificationId: string,
  ): Promise<InAppNotification | undefined>;
  markRead(
    actor: InboxActor,
    notificationId: string,
    now: Date,
  ): Promise<InboxChange | undefined>;
  markUnread(
    actor: InboxActor,
    notificationId: string,
  ): Promise<InboxChange | undefined>;
  /** Returns the number of notifications that changed to read. */
  markAllRead(actor: InboxActor, now: Date): Promise<number>;
  /**
   * Soft delete. Undefined when the id is not an inbox notification of the actor; `changed` is
   * false when it was already deleted (idempotent repeat).
   */
  softDelete(
    actor: InboxActor,
    notificationId: string,
    now: Date,
  ): Promise<{ readonly changed: boolean } | undefined>;
}

const TRIP_DATE = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

function isTripDate(value: string) {
  return TRIP_DATE.test(value) && isISO8601(value, { strict: true });
}

/** Proto3 sends '' for an absent optional string. */
function optionalText(value: string | undefined | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function ownerOf(actor: InboxActor): InboxOwner {
  return {
    userId: actor.userId,
    ...(actor.customerIdentityId !== undefined && {
      customerIdentityId: actor.customerIdentityId,
    }),
  };
}

/**
 * Inbox of the signed-in actor. Every query is scoped to the actor (stored recipient user id,
 * or the actor's customer identity), so another user's notification id reads as not found.
 */
@Injectable()
export class InAppNotificationsUseCases {
  constructor(
    @Inject(IN_APP_NOTIFICATIONS)
    private readonly repository: InAppNotificationsRepository,
    private readonly signals: NotificationRealtimeSignals,
  ) {}

  async announce(input: AnnounceDeliveryTripRequest) {
    if (
      !isUUID(input.tripId) ||
      !isUUID(input.shipperUserId) ||
      !isTripDate(input.date)
    )
      throw new BadRequestException('Invalid delivery trip announcement');
    const result = await this.repository.announceTrip({
      tripId: input.tripId.toLowerCase(),
      shipperUserId: input.shipperUserId.toLowerCase(),
      date: input.date,
    });
    return this.announced(result);
  }

  async announceShipperChange(input: AnnounceShipperDeliveryChangeRequest) {
    const revoked = input.changeType === 'DELIVERY_ASSIGNMENT_REVOKED';
    if (
      !SHIPPER_DELIVERY_CHANGE_TYPES.includes(input.changeType) ||
      !isUUID(input.tripId) ||
      !isUUID(input.shipperUserId) ||
      !isTripDate(input.date) ||
      (revoked
        ? !input.deliveryId || !isUUID(input.deliveryId)
        : input.deliveryId !== undefined && input.deliveryId !== '')
    )
      throw new BadRequestException('Invalid shipper delivery change');
    const result = await this.repository.announceShipperChange({
      changeType: input.changeType,
      tripId: input.tripId.toLowerCase(),
      shipperUserId: input.shipperUserId.toLowerCase(),
      date: input.date,
      ...(revoked && { deliveryId: input.deliveryId?.toLowerCase() }),
    });
    return this.announced(result);
  }

  /**
   * `page` >= 1: deprecated offset paging (shipper app). `page` 0: cursor paging, newest first.
   */
  async list(
    actor: InboxActor,
    request: {
      readonly page: number;
      readonly limit: number;
      readonly unreadOnly: boolean;
      readonly cursor?: string;
      readonly status?: string;
    },
  ): Promise<ListOwnNotificationsResponse> {
    const status = this.statusFilter(request.status, request.unreadOnly);
    const limit = request.limit === 0 ? INBOX_DEFAULT_LIMIT : request.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > INBOX_MAX_LIMIT)
      throw new BadRequestException('Invalid notifications pagination');
    const cursor = optionalText(request.cursor);
    const page = request.page ?? 0;
    if (page !== 0 && cursor === undefined) {
      if (
        !Number.isInteger(page) ||
        page < 1 ||
        (page - 1) * limit > 2_147_483_647
      )
        throw new BadRequestException('Invalid notifications pagination');
      return this.repository.listPage(actor, { page, limit, status });
    }
    let after: InboxCursor | undefined;
    if (cursor !== undefined) {
      after = decodeInboxCursor(cursor);
      if (after === undefined)
        throw new BadRequestException('Invalid notifications cursor');
    }
    const result = await this.repository.listAfter(actor, {
      after,
      limit,
      status,
    });
    const last = result.items[result.items.length - 1];
    return {
      items: result.items.map(({ item }) => item),
      total: 0,
      unreadCount: result.unreadCount,
      ...(result.hasMore &&
        last !== undefined && {
          nextCursor: encodeInboxCursor({
            createdAt: last.createdAt,
            id: last.item.notificationId,
          }),
        }),
    };
  }

  async countUnread(actor: InboxActor) {
    return { unreadCount: await this.repository.countUnread(actor) };
  }

  async get(actor: InboxActor, notificationId: string) {
    const item = await this.repository.findOwn(
      actor,
      this.notificationId(notificationId),
    );
    if (!item) throw new NotFoundException('Notification not found');
    return item;
  }

  /** Idempotent: a repeat changes nothing and publishes nothing. */
  async markRead(actor: InboxActor, notificationId: string) {
    const now = new Date();
    const result = await this.repository.markRead(
      actor,
      this.notificationId(notificationId),
      now,
    );
    if (!result) throw new NotFoundException('Notification not found');
    if (result.changed)
      this.signals.read(ownerOf(actor), result.item.notificationId, now);
    return result.item;
  }

  /** Idempotent: an unread notification stays unread. */
  async markUnread(actor: InboxActor, notificationId: string) {
    const result = await this.repository.markUnread(
      actor,
      this.notificationId(notificationId),
    );
    if (!result) throw new NotFoundException('Notification not found');
    if (result.changed)
      this.signals.unread(ownerOf(actor), result.item.notificationId);
    return result.item;
  }

  /** Idempotent: a repeat marks nothing and returns 0. */
  async markAllRead(actor: InboxActor) {
    const now = new Date();
    const markedCount = await this.repository.markAllRead(actor, now);
    if (markedCount > 0) this.signals.readAll(ownerOf(actor), now, markedCount);
    return { markedCount };
  }

  /** Soft delete; a repeat on an own deleted notification succeeds. */
  async delete(actor: InboxActor, notificationId: string) {
    const id = this.notificationId(notificationId);
    const result = await this.repository.softDelete(actor, id, new Date());
    if (!result) throw new NotFoundException('Notification not found');
    if (result.changed) this.signals.deleted(ownerOf(actor), id);
    return { notificationId: id };
  }

  private announced(result: AnnouncedNotification) {
    if (result.created !== undefined) {
      this.signals.created(result.created.recipient, {
        id: result.created.item.notificationId,
        notificationType: result.created.item.notificationType,
        title: result.created.item.title,
        createdAt: result.created.createdAt,
      });
    }
    return { notificationId: result.notificationId };
  }

  private notificationId(value: string): string {
    if (!isUUID(value))
      throw new BadRequestException('Invalid notification ID');
    return value.toLowerCase();
  }

  private statusFilter(
    status: string | undefined,
    unreadOnly: boolean,
  ): OwnNotificationStatusFilter | undefined {
    const value = optionalText(status);
    if (value === undefined) return unreadOnly ? 'unread' : undefined;
    if (
      !(OWN_NOTIFICATION_STATUS_FILTERS as readonly string[]).includes(value) ||
      (unreadOnly && value !== 'unread')
    )
      throw new BadRequestException('Invalid notifications status filter');
    return value as OwnNotificationStatusFilter;
  }
}
