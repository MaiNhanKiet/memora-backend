import { ConflictException, Injectable } from '@nestjs/common';
import type {
  AnnounceDeliveryTripRequest,
  AnnounceShipperDeliveryChangeRequest,
  InAppNotification,
} from '@app/contracts';
import type { InAppNotificationsRepository } from '../application/in-app-notifications.use-cases';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  Prisma,
  type notifications,
} from '../../../../../generated/prisma/client';
import {
  NotificationDuplicateError,
  type NewNotification,
  type NotificationRecord,
  type NotificationRepository,
  type SweepableNotification,
} from '../application/notification.repository';

@Injectable()
export class PrismaNotificationRepository
  implements NotificationRepository, InAppNotificationsRepository
{
  constructor(private readonly prisma: PrismaService) {}

  announceTrip({ tripId, shipperUserId, date }: AnnounceDeliveryTripRequest) {
    return this.saveInApp({
      dedupeKey: 'delivery-trip-announced:' + tripId,
      notificationType: 'DELIVERY_TRIP_PUBLISHED',
      shipperUserId,
      referenceType: 'DELIVERY_TRIP',
      referenceId: tripId,
      title: 'MEMORA – Chuyến giao đã được phát hành',
      body: `Chuyến giao ngày ${date} đã được phát hành. Bạn có thể xem kiện hàng và lịch giao trong ứng dụng.`,
      conflict: 'Delivery trip announcement changed',
    });
  }

  /** One notice per cancelled trip, or per delivery removed from a trip (dedupe keys). */
  announceShipperChange({
    changeType,
    shipperUserId,
    tripId,
    date,
    deliveryId,
  }: AnnounceShipperDeliveryChangeRequest) {
    if (changeType === 'DELIVERY_ASSIGNMENT_REVOKED' && deliveryId)
      return this.saveInApp({
        dedupeKey: `delivery-assignment-revoked:${tripId}:${deliveryId}`,
        notificationType: changeType,
        shipperUserId,
        referenceType: 'DELIVERY',
        referenceId: deliveryId,
        title: 'MEMORA – Phân công giao hàng đã được thu hồi',
        body: `Một điểm giao trong chuyến ngày ${date} đã được rút khỏi chuyến và không còn được phân công cho bạn.`,
        conflict: 'Delivery assignment notice changed',
      });
    return this.saveInApp({
      dedupeKey: 'delivery-trip-rescheduled:' + tripId,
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
    dedupeKey: string;
    notificationType: string;
    shipperUserId: string;
    referenceType: string;
    referenceId: string;
    title: string;
    body: string;
    conflict: string;
  }) {
    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.notifications.createMany({
        data: {
          dedupe_key: input.dedupeKey,
          notification_type: input.notificationType,
          recipient_user_id: input.shipperUserId,
          reference_type: input.referenceType,
          reference_id: input.referenceId,
          title: input.title,
          body: input.body,
          channel: 'IN_APP',
          status: 'SENT',
          sent_at: new Date(),
        },
        skipDuplicates: true,
      });
      return tx.notifications.findFirstOrThrow({
        where: { dedupe_key: input.dedupeKey },
      });
    });
    if (
      saved.recipient_user_id !== input.shipperUserId ||
      saved.notification_type !== input.notificationType ||
      saved.reference_id !== input.referenceId ||
      saved.body !== input.body
    )
      throw new ConflictException(input.conflict);
    return { notificationId: saved.id };
  }

  async list(userId: string, page: number, limit: number, unreadOnly: boolean) {
    const where = {
      recipient_user_id: userId,
      channel: 'IN_APP',
      status: 'SENT',
    };
    const filtered = unreadOnly ? { ...where, read_at: null } : where;
    const [rows, total, unreadCount] = await this.prisma.$transaction(
      [
        this.prisma.notifications.findMany({
          where: filtered,
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.notifications.count({ where: filtered }),
        this.prisma.notifications.count({ where: { ...where, read_at: null } }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { items: rows.map(toInApp), total, unreadCount };
  }

  async markAllRead(userId: string, now: Date) {
    const { count } = await this.prisma.notifications.updateMany({
      where: {
        recipient_user_id: userId,
        channel: 'IN_APP',
        status: 'SENT',
        read_at: null,
      },
      data: { read_at: now },
    });
    return { markedCount: count };
  }

  async markRead(userId: string, notificationId: string, now: Date) {
    const where = {
      id: notificationId,
      recipient_user_id: userId,
      channel: 'IN_APP',
      status: 'SENT',
    };
    return this.prisma.$transaction(async (tx) => {
      await tx.notifications.updateMany({
        where: { ...where, read_at: null },
        data: { read_at: now },
      });
      const row = await tx.notifications.findFirst({ where });
      return row ? toInApp(row) : undefined;
    });
  }

  async insert(input: NewNotification): Promise<NotificationRecord> {
    try {
      const row = await this.prisma.notifications.create({
        data: {
          dedupe_key: input.dedupeKey,
          notification_type: input.notificationType,
          recipient_email: input.recipientEmail,
          recipient_user_id: input.recipientUserId ?? null,
          recipient_customer_identity_id:
            input.recipientCustomerIdentityId ?? null,
          reference_type: input.referenceType ?? null,
          reference_id: input.referenceId ?? null,
          title: input.title,
          body: input.body,
          channel: 'EMAIL',
          status: 'PENDING',
          scheduled_at: input.scheduledAt,
        },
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
    const row = await this.prisma.notifications.findUnique({ where: { id } });
    return row === null ? undefined : toRecord(row);
  }

  async findByDedupeKey(
    dedupeKey: string,
  ): Promise<NotificationRecord | undefined> {
    const row = await this.prisma.notifications.findFirst({
      where: { dedupe_key: dedupeKey },
    });
    return row === null ? undefined : toRecord(row);
  }

  async claimAttempt(id: string): Promise<NotificationRecord | undefined> {
    const claimed = await this.prisma.notifications.updateMany({
      where: { id, status: 'PENDING' },
      data: { attempt_count: { increment: 1 } },
    });
    if (claimed.count === 0) {
      return undefined;
    }
    return this.findById(id);
  }

  async markSent(id: string, sentAt: Date): Promise<boolean> {
    const result = await this.prisma.notifications.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'SENT', sent_at: sentAt, failure_reason: null },
    });
    return result.count > 0;
  }

  async markFailed(id: string, reason: string): Promise<boolean> {
    const result = await this.prisma.notifications.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED', failure_reason: reason },
    });
    return result.count > 0;
  }

  async findSweepable(query: {
    now: Date;
    createdBefore: Date;
    maxAttempts: number;
    limit: number;
  }): Promise<readonly SweepableNotification[]> {
    const rows = await this.prisma.notifications.findMany({
      where: {
        channel: 'EMAIL',
        status: 'PENDING',
        OR: [{ scheduled_at: null }, { scheduled_at: { lte: query.now } }],
        created_at: { lt: query.createdBefore },
        attempt_count: { lt: query.maxAttempts },
      },
      orderBy: { created_at: 'asc' },
      take: query.limit,
      select: { id: true, scheduled_at: true },
    });
    return rows.map((row) => ({ id: row.id, scheduledAt: row.scheduled_at }));
  }
}

function toInApp(row: notifications): InAppNotification {
  return {
    notificationId: row.id,
    notificationType: row.notification_type,
    title: row.title,
    body: row.body,
    referenceType: row.reference_type ?? undefined,
    referenceId: row.reference_id ?? undefined,
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at?.toISOString(),
  };
}

function toRecord(row: notifications): NotificationRecord {
  return {
    id: row.id,
    notificationType: row.notification_type,
    recipientEmail: row.recipient_email,
    title: row.title,
    body: row.body,
    status: row.status,
    scheduledAt: row.scheduled_at,
    referenceType: row.reference_type ?? undefined,
    referenceId: row.reference_id ?? undefined,
    sentAt: row.sent_at ?? undefined,
    attemptCount: row.attempt_count,
    createdAt: row.created_at,
  };
}
