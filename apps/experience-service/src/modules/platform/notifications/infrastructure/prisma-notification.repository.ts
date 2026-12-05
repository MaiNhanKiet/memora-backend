import { Injectable } from '@nestjs/common';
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
export class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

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
