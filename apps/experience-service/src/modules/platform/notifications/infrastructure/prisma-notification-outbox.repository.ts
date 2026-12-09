import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  ClaimedOutboxRow,
  NotificationOutboxKind,
  NotificationOutboxRepository,
  NotificationOutboxSummary,
} from '../application/notification-outbox';

const PENDING = 'PENDING';
const DONE = 'DONE';
const FAILED = 'FAILED';

interface RawClaimedRow {
  readonly id: string;
  readonly notification_id: string | null;
  readonly kind: string;
  readonly payload_json: unknown;
  readonly attempts: number;
}

/**
 * platform.notification_outbox. The claim is one statement: due PENDING rows whose lease is free
 * are locked with FOR UPDATE SKIP LOCKED (a row locked by another dispatcher is skipped, never
 * waited on) and stamped with this dispatcher's id and a lease measured on the database clock.
 * Settling a row requires still holding it (locked_by), so a dispatcher whose lease was taken
 * over cannot overwrite the new owner's result.
 */
@Injectable()
export class PrismaNotificationOutboxRepository implements NotificationOutboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  async claim(input: {
    workerId: string;
    leaseMs: number;
    limit: number;
    kinds: readonly NotificationOutboxKind[];
  }): Promise<readonly ClaimedOutboxRow[]> {
    if (input.kinds.length === 0 || input.limit <= 0) {
      return [];
    }
    const rows = await this.prisma.$queryRaw<RawClaimedRow[]>`
      UPDATE platform.notification_outbox AS o
         SET locked_by = ${input.workerId},
             locked_until = now() + (${Math.trunc(input.leaseMs)}::int * interval '1 millisecond')
       WHERE o.id IN (
         SELECT c.id
           FROM platform.notification_outbox AS c
          WHERE c.status = 'PENDING'
            AND c.available_at <= now()
            AND (c.locked_until IS NULL OR c.locked_until < now())
            AND c.kind IN (${Prisma.join([...input.kinds])})
          ORDER BY c.available_at, c.id
          LIMIT ${Math.trunc(input.limit)}::int
          FOR UPDATE SKIP LOCKED
       )
      RETURNING o.id, o.notification_id, o.kind, o.payload_json, o.attempts`;
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      notificationId: row.notification_id,
      payload: row.payload_json,
      attempts: Number(row.attempts),
    }));
  }

  async complete(id: string, workerId: string, now: Date): Promise<boolean> {
    const { count } = await this.prisma.notification_outbox.updateMany({
      where: { id, status: PENDING, locked_by: workerId },
      data: {
        status: DONE,
        processed_at: now,
        last_error: null,
        locked_by: null,
        locked_until: null,
      },
    });
    return count > 0;
  }

  async retryLater(
    id: string,
    workerId: string,
    input: { attempts: number; availableAt: Date; error: string },
  ): Promise<boolean> {
    const { count } = await this.prisma.notification_outbox.updateMany({
      where: { id, status: PENDING, locked_by: workerId },
      data: {
        attempts: input.attempts,
        available_at: input.availableAt,
        last_error: input.error.slice(0, 200),
        locked_by: null,
        locked_until: null,
      },
    });
    return count > 0;
  }

  async fail(
    id: string,
    workerId: string,
    input: { attempts: number; error: string },
  ): Promise<boolean> {
    const { count } = await this.prisma.notification_outbox.updateMany({
      where: { id, status: PENDING, locked_by: workerId },
      data: {
        status: FAILED,
        attempts: input.attempts,
        last_error: input.error.slice(0, 200),
        locked_by: null,
        locked_until: null,
      },
    });
    return count > 0;
  }

  async purgeDone(before: Date, limit: number): Promise<number> {
    const rows = await this.prisma.notification_outbox.findMany({
      where: { status: DONE, processed_at: { lt: before } },
      orderBy: { processed_at: 'asc' },
      take: limit,
      select: { id: true },
    });
    if (rows.length === 0) {
      return 0;
    }
    const { count } = await this.prisma.notification_outbox.deleteMany({
      where: { status: DONE, id: { in: rows.map((row) => row.id) } },
    });
    return count;
  }

  async summary(since: Date): Promise<NotificationOutboxSummary> {
    const [pending, failed, failedDeliveries] = await Promise.all([
      this.prisma.notification_outbox.count({ where: { status: PENDING } }),
      this.prisma.notification_outbox.count({ where: { status: FAILED } }),
      this.prisma.notification_deliveries.count({
        where: { status: FAILED, updated_at: { gte: since } },
      }),
    ]);
    return { pending, failed, failedDeliveries };
  }
}
