import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import type {
  AnnounceDeliveryTripRequest,
  AnnounceShipperDeliveryChangeRequest,
  InAppNotification,
  NotificationRealtimeMessage,
  OwnNotificationStatusFilter,
} from '@app/contracts';
import {
  ownerOf,
  type AnnouncedNotification,
  type InAppNotificationsRepository,
  type InboxActor,
  type InboxChange,
  type InboxItem,
} from '../application/in-app-notifications.use-cases';
import {
  outboxPayload,
  type NotificationOutboxEntry,
} from '../application/notification-outbox';
import { notificationSignals } from '../application/notification-realtime-signals';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  Prisma,
  type notification_deliveries,
  type notifications,
} from '../../../../../generated/prisma/client';
import {
  NotificationDuplicateError,
  type ClaimedEmailDelivery,
  type ClaimedPushDelivery,
  type NewNotification,
  type NotificationDeliveryChannel,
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
const PUSH = 'PUSH';
const PENDING = 'PENDING';

type Tx = Prisma.TransactionClient;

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

  announceTrip(
    { tripId, shipperUserId, date }: AnnounceDeliveryTripRequest,
    push: boolean,
  ) {
    return this.saveInApp(push, {
      // Per courier: a trip given to another courier is announced again to the new one.
      eventId: `delivery-trip-announced:${tripId}:${shipperUserId}`,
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
  announceShipperChange(
    {
      changeType,
      shipperUserId,
      tripId,
      date,
      deliveryId,
    }: AnnounceShipperDeliveryChangeRequest,
    push: boolean,
  ) {
    if (changeType === 'DELIVERY_TRIP_REASSIGNED')
      return this.saveInApp(push, {
        eventId: `delivery-trip-reassigned:${tripId}:${shipperUserId}`,
        notificationType: changeType,
        shipperUserId,
        referenceType: 'DELIVERY_TRIP',
        referenceId: tripId,
        title: 'MEMORA – Chuyến giao đã được chuyển cho người khác',
        body: `Chuyến giao ngày ${date} đã được chuyển cho nhân viên giao hàng khác và không còn được phân công cho bạn.`,
        conflict: 'Delivery trip reassignment notice changed',
      });
    if (changeType === 'DELIVERY_ASSIGNMENT_REVOKED' && deliveryId)
      return this.saveInApp(push, {
        eventId: `delivery-assignment-revoked:${tripId}:${deliveryId}`,
        notificationType: changeType,
        shipperUserId,
        referenceType: 'DELIVERY',
        referenceId: deliveryId,
        title: 'MEMORA – Phân công giao hàng đã được thu hồi',
        body: `Một điểm giao trong chuyến ngày ${date} đã được rút khỏi chuyến và không còn được phân công cho bạn.`,
        conflict: 'Delivery assignment notice changed',
      });
    return this.saveInApp(push, {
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

  /**
   * One transaction: the notice (skipped when the event id exists) and, only when it is new, its
   * PUSH deliveries and outbox rows (PUBLISH_CREATED, ENQUEUE_PUSH).
   */
  private async saveInApp(
    push: boolean,
    input: {
      eventId: string;
      notificationType: string;
      shipperUserId: string;
      referenceType: string;
      referenceId: string;
      title: string;
      body: string;
      conflict: string;
    },
  ): Promise<AnnouncedNotification> {
    const id = randomUUID();
    const now = new Date();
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
          created_at: now,
        },
        skipDuplicates: true,
      });
      const row = await tx.notifications.findUniqueOrThrow({
        where: { event_id: input.eventId },
      });
      if (count > 0) {
        const pushJobs = push
          ? await createPushDeliveries(tx, {
              notificationId: row.id,
              recipientUserId: input.shipperUserId,
              recipientCustomerIdentityId: undefined,
              dueAt: now,
              now,
            })
          : [];
        await writeOutbox(tx, [createdSignal(row), ...pushJobs]);
      }
      return { created: count > 0, saved: row };
    });
    if (
      saved.recipient_user_id !== input.shipperUserId ||
      saved.notification_type !== input.notificationType ||
      saved.reference_id !== input.referenceId ||
      saved.body !== input.body
    )
      throw new ConflictException(input.conflict);
    return { notificationId: saved.id, created };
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
      signal: notificationSignals.read(ownerOf(actor), notificationId, now),
    });
  }

  markUnread(
    actor: InboxActor,
    notificationId: string,
  ): Promise<InboxChange | undefined> {
    return this.changeReadState(actor, notificationId, {
      when: { read_at: { not: null } },
      set: { read_at: null },
      signal: notificationSignals.unread(
        ownerOf(actor),
        notificationId,
        new Date(),
      ),
    });
  }

  private changeReadState(
    actor: InboxActor,
    notificationId: string,
    change: {
      when: Prisma.notificationsWhereInput;
      set: Prisma.notificationsUpdateManyMutationInput;
      signal: NotificationRealtimeMessage | undefined;
    },
  ): Promise<InboxChange | undefined> {
    const own = { AND: [inboxOf(actor), { id: notificationId }] };
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.notifications.updateMany({
        where: { AND: [own, change.when] },
        data: change.set,
      });
      if (count > 0) {
        await writeOutbox(tx, [stateSignal(notificationId, change.signal)]);
      }
      const row = await tx.notifications.findFirst({ where: own });
      return row === null
        ? undefined
        : { item: toInApp(row), changed: count > 0 };
    });
  }

  async markAllRead(actor: InboxActor, now: Date) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.notifications.updateMany({
        where: unreadOf(actor),
        data: { read_at: now },
      });
      if (count > 0) {
        await writeOutbox(tx, [
          stateSignal(
            undefined,
            notificationSignals.readAll(ownerOf(actor), now, count),
          ),
        ]);
      }
      return count;
    });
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
      if (count > 0) {
        await writeOutbox(tx, [
          stateSignal(
            notificationId,
            notificationSignals.deleted(ownerOf(actor), notificationId, now),
          ),
        ]);
      }
      return { changed: count > 0 };
    });
  }

  // ---------------------------------------------------------------------------
  // Notifications with EMAIL delivery (EnqueueNotification, worker, sweeper, retention)
  // ---------------------------------------------------------------------------

  async insert(input: NewNotification): Promise<NotificationRecord> {
    try {
      return await this.prisma.$transaction((tx) => this.insertIn(tx, input));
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

  private async insertIn(
    tx: Tx,
    input: NewNotification,
  ): Promise<NotificationRecord> {
    const row = await tx.notifications.create({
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
      },
    });
    const email = input.channels.email
      ? await tx.notification_deliveries.create({
          data: {
            id: randomUUID(),
            notification_id: row.id,
            channel: EMAIL,
            status: PENDING,
            scheduled_at: input.scheduledAt,
            created_at: input.createdAt,
            updated_at: input.createdAt,
          },
        })
      : undefined;
    const pushJobs = input.channels.push
      ? await createPushDeliveries(tx, {
          notificationId: row.id,
          recipientUserId: input.recipientUserId,
          recipientCustomerIdentityId: input.recipientCustomerIdentityId,
          dueAt: input.scheduledAt,
          now: input.createdAt,
        })
      : [];
    await writeOutbox(tx, [
      input.realtime && {
        kind: 'PUBLISH_CREATED',
        notificationId: row.id,
        message: input.realtime,
      },
      email && {
        kind: 'ENQUEUE_EMAIL',
        notificationId: row.id,
        deliveryId: email.id,
        dueAt: input.scheduledAt,
      },
      ...pushJobs,
    ]);
    return toRecord({
      ...row,
      notification_deliveries: email === undefined ? [] : [email],
    });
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

  async claimPushAttempt(
    deliveryId: string,
  ): Promise<ClaimedPushDelivery | undefined> {
    const claimed = await this.prisma.notification_deliveries.updateMany({
      where: { id: deliveryId, channel: PUSH, status: PENDING },
      data: { attempt_count: { increment: 1 }, updated_at: new Date() },
    });
    if (claimed.count === 0) {
      return undefined;
    }
    const row = await this.prisma.notification_deliveries.findUnique({
      where: { id: deliveryId },
      include: { notifications: true, push_devices: true },
    });
    if (row === null) {
      return undefined;
    }
    const notification = row.notifications;
    const device = row.push_devices;
    return {
      deliveryId: row.id,
      notificationId: notification.id,
      notificationType: notification.notification_type,
      title: notification.title,
      body: notification.body,
      referenceType: notification.reference_type ?? undefined,
      referenceId: notification.reference_id ?? undefined,
      recipientUserId: notification.recipient_user_id ?? undefined,
      recipientCustomerIdentityId:
        notification.recipient_customer_identity_id ?? undefined,
      notificationDeleted: notification.deleted_at !== null,
      device:
        device === null
          ? undefined
          : {
              id: device.id,
              userId: device.user_id,
              customerIdentityId: device.customer_identity_id ?? undefined,
              fcmToken: device.fcm_token,
              active: device.active,
            },
      attemptCount: row.attempt_count,
    };
  }

  async markDeliverySent(
    deliveryId: string,
    sentAt: Date,
    providerMessageId?: string,
  ): Promise<boolean> {
    const result = await this.prisma.notification_deliveries.updateMany({
      where: { id: deliveryId, status: PENDING },
      data: {
        status: 'SENT',
        sent_at: sentAt,
        last_error: null,
        ...(providerMessageId !== undefined && {
          provider_message_id: providerMessageId.slice(0, 200),
        }),
        updated_at: new Date(),
      },
    });
    return result.count > 0;
  }

  async markDeliverySkipped(
    deliveryId: string,
    reason: string,
  ): Promise<boolean> {
    const result = await this.prisma.notification_deliveries.updateMany({
      where: { id: deliveryId, status: PENDING },
      data: {
        status: 'SKIPPED',
        last_error: reason.slice(0, 200),
        updated_at: new Date(),
      },
    });
    return result.count > 0;
  }

  async deactivatePushDevice(
    deviceId: string,
    fcmToken: string,
    now: Date,
  ): Promise<boolean> {
    const result = await this.prisma.push_devices.updateMany({
      where: { id: deviceId, fcm_token: fcmToken, active: true },
      data: { active: false, updated_at: now },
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

  async findSweepableDeliveries(query: {
    channel: NotificationDeliveryChannel;
    now: Date;
    createdBefore: Date;
    maxAttempts: number;
    limit: number;
  }): Promise<readonly SweepableDelivery[]> {
    const rows = await this.prisma.notification_deliveries.findMany({
      where: {
        channel: query.channel,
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

/**
 * One PUSH delivery per active device of the recipient: devices of the recipient user, or
 * registered by a user linked to the recipient customer identity (same matching as the inbox).
 * Returns the outbox rows that queue them.
 */
async function createPushDeliveries(
  tx: Tx,
  input: {
    notificationId: string;
    recipientUserId: string | undefined;
    recipientCustomerIdentityId: string | undefined;
    dueAt: Date;
    now: Date;
  },
): Promise<NotificationOutboxEntry[]> {
  const owners: Prisma.push_devicesWhereInput[] = [];
  if (input.recipientUserId !== undefined) {
    owners.push({ user_id: input.recipientUserId });
  }
  if (input.recipientCustomerIdentityId !== undefined) {
    owners.push({ customer_identity_id: input.recipientCustomerIdentityId });
  }
  if (owners.length === 0) {
    return [];
  }
  const devices = await tx.push_devices.findMany({
    where: { active: true, OR: owners },
    orderBy: { created_at: 'asc' },
    select: { id: true },
  });
  if (devices.length === 0) {
    return [];
  }
  const rows = devices.map((device) => ({
    id: randomUUID(),
    notification_id: input.notificationId,
    channel: PUSH,
    push_device_id: device.id,
    status: PENDING,
    scheduled_at: input.dueAt,
    created_at: input.now,
    updated_at: input.now,
  }));
  await tx.notification_deliveries.createMany({ data: rows });
  return rows.map((row) => ({
    kind: 'ENQUEUE_PUSH',
    notificationId: input.notificationId,
    deliveryId: row.id,
    dueAt: input.dueAt,
  }));
}

/** Writes the outbox rows of one transaction (unset entries are skipped). */
async function writeOutbox(
  tx: Tx,
  entries: readonly (NotificationOutboxEntry | undefined | false)[],
): Promise<void> {
  const rows = entries.filter(
    (entry): entry is NotificationOutboxEntry =>
      entry !== undefined && entry !== false,
  );
  if (rows.length === 0) {
    return;
  }
  await tx.notification_outbox.createMany({
    data: rows.map((entry) => ({
      notification_id: entry.notificationId ?? null,
      kind: entry.kind,
      payload_json: outboxPayload(entry) as Prisma.InputJsonObject,
    })),
  });
}

function createdSignal(
  row: notifications,
): NotificationOutboxEntry | undefined {
  const { recipient } = toInboxItem(row);
  const message = notificationSignals.created(recipient, {
    id: row.id,
    notificationType: row.notification_type,
    title: row.title,
    createdAt: row.created_at,
  });
  return message === undefined
    ? undefined
    : { kind: 'PUBLISH_CREATED', notificationId: row.id, message };
}

function stateSignal(
  notificationId: string | undefined,
  message: NotificationRealtimeMessage | undefined,
): NotificationOutboxEntry | undefined {
  return message === undefined
    ? undefined
    : { kind: 'PUBLISH_STATE', notificationId, message };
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
