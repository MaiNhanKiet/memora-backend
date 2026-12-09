import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import type {
  AnnounceDeliveryTripRequest,
  AnnounceShipperDeliveryChangeRequest,
  InAppNotification,
  OwnNotificationStatusFilter,
} from '@app/contracts';
import type {
  AnnouncedNotification,
  InAppNotificationsRepository,
  InboxActor,
  InboxChange,
  InboxItem,
} from '../application/in-app-notifications.use-cases';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  Prisma,
  type notification_deliveries,
  type notifications,
} from '../../../../../generated/prisma/client';
import {
  NotificationDuplicateError,
  type ClaimedEmailDelivery,
  type NewNotification,
  type NotificationRecord,
  type NotificationRepository,
  type SweepableDelivery,
} from '../application/notification.repository';
import type { InboxCursor } from '../domain/notification-cursor';
import {
  buildNavigationData,
  type NotificationNavigationData,
} from '../domain/notification-inbox-policy';

const EMAIL = 'EMAIL';
const PENDING = 'PENDING';

/** Only the EMAIL delivery of a notification (there is at most one). */
const WITH_EMAIL_DELIVERY = {
  notification_deliveries: { where: { channel: EMAIL }, take: 1 },
} satisfies Prisma.notificationsInclude;

type NotificationWithEmail = notifications & {
  notification_deliveries: notification_deliveries[];
};

@Injectable()
export class PrismaNotificationRepository
  implements NotificationRepository, InAppNotificationsRepository
{
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // Shipper in-app notices (no email delivery)
  // ---------------------------------------------------------------------------

  announceTrip({ tripId, shipperUserId, date }: AnnounceDeliveryTripRequest) {
    return this.saveInApp({
      eventId: 'delivery-trip-announced:' + tripId,
      notificationType: 'DELIVERY_TRIP_PUBLISHED',
      shipperUserId,
      referenceType: 'DELIVERY_TRIP',
      referenceId: tripId,
      title: 'MEMORA – Chuyến giao đã được phát hành',
      body: `Chuyến giao ngày ${date} đã được phát hành. Bạn có thể xem kiện hàng và lịch giao trong ứng dụng.`,
      conflict: 'Delivery trip announcement changed',
    });
  }

  /** One notice per cancelled trip, or per delivery removed from a trip (event ids). */
  announceShipperChange({
    changeType,
    shipperUserId,
    tripId,
    date,
    deliveryId,
  }: AnnounceShipperDeliveryChangeRequest) {
    if (changeType === 'DELIVERY_ASSIGNMENT_REVOKED' && deliveryId)
      return this.saveInApp({
        eventId: `delivery-assignment-revoked:${tripId}:${deliveryId}`,
        notificationType: changeType,
        shipperUserId,
        referenceType: 'DELIVERY',
        referenceId: deliveryId,
        title: 'MEMORA – Phân công giao hàng đã được thu hồi',
        body: `Một điểm giao trong chuyến ngày ${date} đã được rút khỏi chuyến và không còn được phân công cho bạn.`,
        conflict: 'Delivery assignment notice changed',
      });
    return this.saveInApp({
      eventId: 'delivery-trip-rescheduled:' + tripId,
      notificationType: 'DELIVERY_RESCHEDULED',
      shipperUserId,
      referenceType: 'DELIVERY_TRIP',
      referenceId: tripId,
      title: 'MEMORA – Lịch giao đã thay đổi',
      body: `Chuyến giao ngày ${date} đã bị huỷ. Các điểm giao trong chuyến sẽ được xếp lại lịch, bạn có thể xem lịch giao mới trong ứng dụng.`,
      conflict: 'Delivery reschedule notice changed',
    });
  }

  private async saveInApp(input: {
    eventId: string;
    notificationType: string;
    shipperUserId: string;
    referenceType: string;
    referenceId: string;
    title: string;
    body: string;
    conflict: string;
  }): Promise<AnnouncedNotification> {
    const id = randomUUID();
    const { created, saved } = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.notifications.createMany({
        data: {
          id,
          event_id: input.eventId,
          dedupe_key: input.eventId,
          notification_type: input.notificationType,
          recipient_user_id: input.shipperUserId,
          reference_type: input.referenceType,
          reference_id: input.referenceId,
          title: input.title,
          body: input.body,
          inbox_visible: true,
          data_json: navigationJson(
            buildNavigationData({
              notificationId: id,
              notificationType: input.notificationType,
              referenceType: input.referenceType,
              referenceId: input.referenceId,
              actionPath: undefined,
            }),
          ),
          created_at: new Date(),
        },
        skipDuplicates: true,
      });
      const row = await tx.notifications.findUniqueOrThrow({
        where: { event_id: input.eventId },
      });
      return { created: count > 0, saved: row };
    });
    if (
      saved.recipient_user_id !== input.shipperUserId ||
      saved.notification_type !== input.notificationType ||
      saved.reference_id !== input.referenceId ||
      saved.body !== input.body
    )
      throw new ConflictException(input.conflict);
    return {
      notificationId: saved.id,
      ...(created && { created: toInboxItem(saved) }),
    };
  }

  // ---------------------------------------------------------------------------
  // Inbox of the actor
  // ---------------------------------------------------------------------------

  async listPage(
    actor: InboxActor,
    query: {
      page: number;
      limit: number;
      status: OwnNotificationStatusFilter | undefined;
    },
  ) {
    const where = { AND: [inboxOf(actor), statusWhere(query.status)] };
    const [rows, total, unreadCount] = await this.prisma.$transaction(
      [
        this.prisma.notifications.findMany({
          where,
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
        this.prisma.notifications.count({ where }),
        this.prisma.notifications.count({ where: unreadOf(actor) }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { items: rows.map(toInApp), total, unreadCount };
  }

  async listAfter(
    actor: InboxActor,
    query: {
      after: InboxCursor | undefined;
      limit: number;
      status: OwnNotificationStatusFilter | undefined;
    },
  ) {
    const where: Prisma.notificationsWhereInput = {
      AND: [
        inboxOf(actor),
        statusWhere(query.status),
        query.after === undefined ? {} : afterCursor(query.after),
      ],
    };
    const [rows, unreadCount] = await this.prisma.$transaction(
      [
        this.prisma.notifications.findMany({
          where,
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          take: query.limit + 1,
        }),
        this.prisma.notifications.count({ where: unreadOf(actor) }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.slice(0, query.limit).map(toInboxItem),
      hasMore: rows.length > query.limit,
      unreadCount,
    };
  }

  countUnread(actor: InboxActor) {
    return this.prisma.notifications.count({ where: unreadOf(actor) });
  }

  async findOwn(actor: InboxActor, notificationId: string) {
    const row = await this.prisma.notifications.findFirst({
      where: { AND: [inboxOf(actor), { id: notificationId }] },
    });
    return row === null ? undefined : toInApp(row);
  }

  markRead(
    actor: InboxActor,
    notificationId: string,
    now: Date,
  ): Promise<InboxChange | undefined> {
    return this.changeReadState(actor, notificationId, {
      when: { read_at: null },
      set: { read_at: now },
    });
  }

  markUnread(
    actor: InboxActor,
    notificationId: string,
  ): Promise<InboxChange | undefined> {
    return this.changeReadState(actor, notificationId, {
      when: { read_at: { not: null } },
      set: { read_at: null },
    });
  }

  private changeReadState(
    actor: InboxActor,
    notificationId: string,
    change: {
      when: Prisma.notificationsWhereInput;
      set: Prisma.notificationsUpdateManyMutationInput;
    },
  ): Promise<InboxChange | undefined> {
    const own = { AND: [inboxOf(actor), { id: notificationId }] };
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.notifications.updateMany({
        where: { AND: [own, change.when] },
        data: change.set,
      });
      const row = await tx.notifications.findFirst({ where: own });
      return row === null
        ? undefined
        : { item: toInApp(row), changed: count > 0 };
    });
  }

  async markAllRead(actor: InboxActor, now: Date) {
    const { count } = await this.prisma.notifications.updateMany({
      where: unreadOf(actor),
      data: { read_at: now },
    });
    return count;
  }

  async softDelete(actor: InboxActor, notificationId: string, now: Date) {
    const own = {
      AND: [recipientOf(actor), { inbox_visible: true, id: notificationId }],
    };
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.notifications.findFirst({
        where: own,
        select: { deleted_at: true },
      });
      if (row === null) return undefined;
      if (row.deleted_at !== null) return { changed: false };
      const { count } = await tx.notifications.updateMany({
        where: { AND: [own, { deleted_at: null }] },
        data: { deleted_at: now },
      });
      return { changed: count > 0 };
    });
  }

  // ---------------------------------------------------------------------------
  // Notifications with EMAIL delivery (EnqueueNotification, worker, sweeper, retention)
  // ---------------------------------------------------------------------------

  async insert(input: NewNotification): Promise<NotificationRecord> {
    try {
      const row = await this.prisma.notifications.create({
        data: {
          id: input.id,
          event_id: input.eventId,
          dedupe_key: input.eventId,
          notification_type: input.notificationType,
          recipient_email: input.recipientEmail ?? null,
          recipient_user_id: input.recipientUserId ?? null,
          recipient_customer_identity_id:
            input.recipientCustomerIdentityId ?? null,
          reference_type: input.referenceType ?? null,
          reference_id: input.referenceId ?? null,
          title: input.title,
          body: input.body,
          inbox_visible: input.inboxVisible,
          data_json: navigationJson(input.data),
          created_at: input.createdAt,
          ...(input.withEmailDelivery && {
            notification_deliveries: {
              create: {
                channel: EMAIL,
                status: PENDING,
                scheduled_at: input.scheduledAt,
                created_at: input.createdAt,
                updated_at: input.createdAt,
              },
            },
          }),
        },
        include: WITH_EMAIL_DELIVERY,
      });
      return toRecord(row);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new NotificationDuplicateError();
      }
      throw error;
    }
  }

  async findById(id: string): Promise<NotificationRecord | undefined> {
    const row = await this.prisma.notifications.findUnique({
      where: { id },
      include: WITH_EMAIL_DELIVERY,
    });
    return row === null ? undefined : toRecord(row);
  }

  async findByEventId(
    eventId: string,
  ): Promise<NotificationRecord | undefined> {
    const row = await this.prisma.notifications.findUnique({
      where: { event_id: eventId },
      include: WITH_EMAIL_DELIVERY,
    });
    return row === null ? undefined : toRecord(row);
  }

  async findEmailDeliveryId(
    notificationId: string,
  ): Promise<string | undefined> {
    const row = await this.prisma.notification_deliveries.findFirst({
      where: { notification_id: notificationId, channel: EMAIL },
      select: { id: true },
    });
    return row?.id;
  }

  async claimEmailAttempt(
    deliveryId: string,
  ): Promise<ClaimedEmailDelivery | undefined> {
    const claimed = await this.prisma.notification_deliveries.updateMany({
      where: { id: deliveryId, channel: EMAIL, status: PENDING },
      data: { attempt_count: { increment: 1 }, updated_at: new Date() },
    });
    if (claimed.count === 0) {
      return undefined;
    }
    const row = await this.prisma.notification_deliveries.findUnique({
      where: { id: deliveryId },
      include: {
        notifications: {
          select: { id: true, recipient_email: true, title: true, body: true },
        },
      },
    });
    if (row === null) {
      return undefined;
    }
    return {
      deliveryId: row.id,
      notificationId: row.notifications.id,
      recipientEmail: row.notifications.recipient_email,
      title: row.notifications.title,
      body: row.notifications.body,
      attemptCount: row.attempt_count,
    };
  }

  async markDeliverySent(deliveryId: string, sentAt: Date): Promise<boolean> {
    const result = await this.prisma.notification_deliveries.updateMany({
      where: { id: deliveryId, status: PENDING },
      data: {
        status: 'SENT',
        sent_at: sentAt,
        last_error: null,
        updated_at: new Date(),
      },
    });
    return result.count > 0;
  }

  async markDeliveryFailed(
    deliveryId: string,
    reason: string,
  ): Promise<boolean> {
    const result = await this.prisma.notification_deliveries.updateMany({
      where: { id: deliveryId, status: PENDING },
      data: {
        status: 'FAILED',
        last_error: reason.slice(0, 200),
        updated_at: new Date(),
      },
    });
    return result.count > 0;
  }

  async findSweepableEmailDeliveries(query: {
    now: Date;
    createdBefore: Date;
    maxAttempts: number;
    limit: number;
  }): Promise<readonly SweepableDelivery[]> {
    const rows = await this.prisma.notification_deliveries.findMany({
      where: {
        channel: EMAIL,
        status: PENDING,
        OR: [{ scheduled_at: null }, { scheduled_at: { lte: query.now } }],
        created_at: { lt: query.createdBefore },
        attempt_count: { lt: query.maxAttempts },
      },
      orderBy: { created_at: 'asc' },
      take: query.limit,
      select: { id: true, scheduled_at: true },
    });
    return rows.map((row) => ({
      deliveryId: row.id,
      scheduledAt: row.scheduled_at,
    }));
  }

  async deleteExpired(createdBefore: Date, limit: number): Promise<number> {
    const expired: Prisma.notificationsWhereInput = {
      created_at: { lt: createdBefore },
      notification_deliveries: { none: { status: PENDING } },
    };
    const rows = await this.prisma.notifications.findMany({
      where: expired,
      orderBy: { created_at: 'asc' },
      take: limit,
      select: { id: true },
    });
    if (rows.length === 0) {
      return 0;
    }
    const { count } = await this.prisma.notifications.deleteMany({
      where: { AND: [expired, { id: { in: rows.map((row) => row.id) } }] },
    });
    return count;
  }
}

/** Stored recipient matches the actor: its user id, or its linked customer identity. */
function recipientOf(actor: InboxActor): Prisma.notificationsWhereInput {
  const match: Prisma.notificationsWhereInput[] = [
    { recipient_user_id: actor.userId },
  ];
  if (actor.customerIdentityId !== undefined) {
    match.push({ recipient_customer_identity_id: actor.customerIdentityId });
  }
  return { OR: match };
}

/** Visible, not deleted inbox notifications of the actor. */
function inboxOf(actor: InboxActor): Prisma.notificationsWhereInput {
  return {
    AND: [recipientOf(actor), { inbox_visible: true, deleted_at: null }],
  };
}

function unreadOf(actor: InboxActor): Prisma.notificationsWhereInput {
  return { AND: [inboxOf(actor), { read_at: null }] };
}

function statusWhere(
  status: OwnNotificationStatusFilter | undefined,
): Prisma.notificationsWhereInput {
  if (status === 'unread') return { read_at: null };
  if (status === 'read') return { read_at: { not: null } };
  return {};
}

/** Strictly after the cursor in (created_at DESC, id DESC) order. */
function afterCursor(cursor: InboxCursor): Prisma.notificationsWhereInput {
  return {
    OR: [
      { created_at: { lt: cursor.createdAt } },
      { created_at: cursor.createdAt, id: { lt: cursor.id } },
    ],
  };
}

function navigationJson(
  data: NotificationNavigationData,
): Prisma.InputJsonObject {
  const json: Record<string, string> = {
    notificationId: data.notificationId,
    type: data.type,
  };
  if (data.referenceType !== undefined) json.referenceType = data.referenceType;
  if (data.referenceId !== undefined) json.referenceId = data.referenceId;
  if (data.actionPath !== undefined) json.actionPath = data.actionPath;
  return json;
}

function actionPathOf(data: Prisma.JsonValue): string | undefined {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return undefined;
  }
  const value = data.actionPath;
  return typeof value === 'string' ? value : undefined;
}

function toInApp(row: notifications): InAppNotification {
  const actionPath = actionPathOf(row.data_json);
  return {
    notificationId: row.id,
    notificationType: row.notification_type,
    title: row.title,
    body: row.body,
    referenceType: row.reference_type ?? undefined,
    referenceId: row.reference_id ?? undefined,
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at?.toISOString(),
    ...(actionPath !== undefined && { actionPath }),
  };
}

function toInboxItem(row: notifications): InboxItem {
  return {
    item: toInApp(row),
    createdAt: row.created_at,
    recipient: {
      ...(row.recipient_user_id !== null && {
        userId: row.recipient_user_id,
      }),
      ...(row.recipient_customer_identity_id !== null && {
        customerIdentityId: row.recipient_customer_identity_id,
      }),
    },
  };
}

function toRecord(row: NotificationWithEmail): NotificationRecord {
  const email = row.notification_deliveries[0];
  return {
    id: row.id,
    eventId: row.event_id,
    notificationType: row.notification_type,
    recipientEmail: row.recipient_email,
    recipientUserId: row.recipient_user_id ?? undefined,
    recipientCustomerIdentityId:
      row.recipient_customer_identity_id ?? undefined,
    title: row.title,
    body: row.body,
    referenceType: row.reference_type ?? undefined,
    referenceId: row.reference_id ?? undefined,
    inboxVisible: row.inbox_visible,
    createdAt: row.created_at,
    ...(email !== undefined && {
      emailDelivery: {
        id: email.id,
        status: email.status,
        attemptCount: email.attempt_count,
        scheduledAt: email.scheduled_at,
        sentAt: email.sent_at ?? undefined,
      },
    }),
  };
}
