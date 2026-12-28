import { Injectable } from '@nestjs/common';
import type {
  NotificationEmailStatus,
  OwnNotificationStatusFilter,
} from '@app/contracts';
import {
  Prisma,
  type notifications,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  NotificationEmailQueue,
  PendingEmailResult,
} from '../application/notification-email.queue';
import {
  NotificationEventKeyConflictError,
  NotificationRecipientNotFoundError,
  type InboxChange,
  type NotificationRepository,
  type StoredNotification,
} from '../application/notification.repository';
import { parseNotificationFacts } from '../domain/notification-catalog';
import type { InboxCursor } from '../domain/inbox-cursor';
import type { NotificationDraft } from '../domain/notification-request';

/** Longer than the slowest send (IAM and Resend timeouts together). */
const SEND_TRANSACTION_TIMEOUT_MS = 30_000;

/** created_at as stored has microseconds, a JavaScript date milliseconds: compare the latter. */
const CREATED_AT_MS = Prisma.sql`date_trunc('milliseconds', created_at)`;

function toStored(row: notifications): StoredNotification {
  return {
    id: row.id,
    userId: row.user_id,
    notificationType: row.notification_type,
    title: row.title,
    body: row.body,
    actionPath: row.link_url ?? undefined,
    facts: parseNotificationFacts(row.email_facts),
    emailStatus: row.email_status as NotificationEmailStatus,
    readAt: row.read_at ?? undefined,
    createdAt: row.created_at,
  };
}

@Injectable()
export class PrismaNotificationRepository
  implements NotificationRepository, NotificationEmailQueue
{
  constructor(private readonly prisma: PrismaService) {}

  async create(
    draft: NotificationDraft,
    userIds: readonly string[],
    now: Date,
  ): Promise<{
    readonly ids: readonly string[];
    readonly created: readonly StoredNotification[];
  }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.notifications.createManyAndReturn({
          data: userIds.map((userId) => ({
            user_id: userId,
            event_key: draft.eventKey,
            notification_type: draft.notificationType,
            title: draft.title,
            body: draft.body,
            link_url: draft.actionPath,
            email_facts: draft.facts?.map(({ label, value }) => ({
              label,
              value,
            })),
            email_status: draft.emailStatus,
            created_at: now,
          })),
          skipDuplicates: true,
        });
        const all =
          created.length === userIds.length
            ? created
            : await tx.notifications.findMany({
                where: {
                  event_key: draft.eventKey,
                  user_id: { in: [...userIds] },
                },
              });
        if (
          all.some((row) => row.notification_type !== draft.notificationType)
        ) {
          throw new NotificationEventKeyConflictError();
        }
        return {
          ids: all.map((row) => row.id),
          created: created.map(toStored),
        };
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new NotificationRecipientNotFoundError();
      }
      throw error;
    }
  }

  async find(notificationId: string): Promise<StoredNotification | undefined> {
    const row = await this.prisma.notifications.findUnique({
      where: { id: notificationId },
    });
    return row === null ? undefined : toStored(row);
  }

  async findOwn(
    userId: string,
    notificationId: string,
  ): Promise<StoredNotification | undefined> {
    const row = await this.prisma.notifications.findFirst({
      where: { id: notificationId, user_id: userId },
    });
    return row === null ? undefined : toStored(row);
  }

  async listAfter(
    userId: string,
    query: {
      readonly after: InboxCursor | undefined;
      readonly limit: number;
      readonly status: OwnNotificationStatusFilter | undefined;
    },
  ): Promise<{
    readonly items: readonly StoredNotification[];
    readonly hasMore: boolean;
  }> {
    const conditions = [Prisma.sql`user_id = ${userId}::uuid`];
    if (query.status !== undefined) {
      conditions.push(
        query.status === 'unread'
          ? Prisma.sql`read_at IS NULL`
          : Prisma.sql`read_at IS NOT NULL`,
      );
    }
    if (query.after !== undefined) {
      conditions.push(
        Prisma.sql`(${CREATED_AT_MS}, id) < (${query.after.createdAt.toISOString()}::timestamptz, ${query.after.id}::uuid)`,
      );
    }
    const rows = await this.prisma.$queryRaw<notifications[]>`
      SELECT * FROM platform.notifications
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY ${CREATED_AT_MS} DESC, id DESC
      LIMIT ${query.limit + 1}`;
    return {
      items: rows.slice(0, query.limit).map(toStored),
      hasMore: rows.length > query.limit,
    };
  }

  async listPage(
    userId: string,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly status: OwnNotificationStatusFilter | undefined;
    },
  ): Promise<{
    readonly items: readonly StoredNotification[];
    readonly total: number;
  }> {
    const where: Prisma.notificationsWhereInput = {
      user_id: userId,
      ...(query.status !== undefined && {
        read_at: query.status === 'unread' ? null : { not: null },
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.notifications.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.notifications.count({ where }),
    ]);
    return { items: rows.map(toStored), total };
  }

  countUnread(userId: string): Promise<number> {
    return this.prisma.notifications.count({
      where: { user_id: userId, read_at: null },
    });
  }

  async setRead(
    userId: string,
    notificationId: string,
    readAt: Date | null,
  ): Promise<InboxChange | undefined> {
    const { count } = await this.prisma.notifications.updateMany({
      where: {
        id: notificationId,
        user_id: userId,
        read_at: readAt === null ? { not: null } : null,
      },
      data: { read_at: readAt },
    });
    const item = await this.findOwn(userId, notificationId);
    return item === undefined ? undefined : { item, changed: count === 1 };
  }

  async markAllRead(userId: string, readAt: Date): Promise<number> {
    const { count } = await this.prisma.notifications.updateMany({
      where: { user_id: userId, read_at: null },
      data: { read_at: readAt },
    });
    return count;
  }

  async failOlderThan(createdBefore: Date): Promise<number> {
    const { count } = await this.prisma.notifications.updateMany({
      where: { email_status: 'PENDING', created_at: { lte: createdBefore } },
      data: { email_status: 'FAILED' },
    });
    return count;
  }

  processNext(
    query: {
      readonly createdAfter: Date;
      readonly skipIds: readonly string[];
    },
    handle: (notice: StoredNotification) => Promise<PendingEmailResult>,
  ): Promise<boolean> {
    return this.prisma.$transaction(
      async (tx) => {
        const [row] = await tx.$queryRaw<notifications[]>`
          SELECT * FROM platform.notifications
          WHERE email_status = 'PENDING'
            AND created_at > ${query.createdAfter.toISOString()}::timestamptz
            AND id <> ALL (${[...query.skipIds]}::uuid[])
          ORDER BY created_at, id
          LIMIT 1
          FOR UPDATE SKIP LOCKED`;
        if (row === undefined) return false;
        const result = await handle(toStored(row));
        if (result !== 'KEEP') {
          await tx.notifications.update({
            where: { id: row.id },
            data: { email_status: result },
          });
        }
        return true;
      },
      { timeout: SEND_TRANSACTION_TIMEOUT_MS },
    );
  }
}
