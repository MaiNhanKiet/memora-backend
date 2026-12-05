import { ConflictException, Injectable } from '@nestjs/common';
import type {
  AnnounceDeliveryTripRequest,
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

  async announceTrip({
    tripId,
    shipperUserId,
    date,
  }: AnnounceDeliveryTripRequest) {
    const dedupeKey = 'delivery-trip-announced:' + tripId;
    const body = `Chuyến giao ngày ${date} đã được phát hành. Bạn có thể xem kiện hàng và lịch giao trong ứng dụng.`;
    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.notifications.createMany({
        data: {
          dedupe_key: dedupeKey,
          notification_type: 'DELIVERY_TRIP_PUBLISHED',
          recipient_user_id: shipperUserId,
          reference_type: 'DELIVERY_TRIP',
          reference_id: tripId,
          title: 'MEMORA – Chuyến giao đã được phát hành',
          body,
          channel: 'IN_APP',
          status: 'SENT',
          sent_at: new Date(),
        },
        skipDuplicates: true,
      });
      return tx.notifications.findFirstOrThrow({
        where: { dedupe_key: dedupeKey },
      });
    });
    if (
      saved.recipient_user_id !== shipperUserId ||
      saved.reference_id !== tripId ||
      saved.body !== body
    )
      throw new ConflictException('Delivery trip announcement changed');
    return { notificationId: saved.id };
  }

  async list(userId: string, page: number, limit: number) {
    const where = {
      recipient_user_id: userId,
      channel: 'IN_APP',
      status: 'SENT',
    };
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.notifications.findMany({
          where,
          orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.notifications.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { items: rows.map(toInApp), total };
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
