import { Injectable } from '@nestjs/common';
import type { OutboxRelayRow, OutboxRelayStore } from '@app/common';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  CustomerNotice,
  CustomerNotifier,
} from '../application/customer-notifier.port';

const PENDING = 'PENDING';

/**
 * Plan commerce-notification-outbox (C-2): the customer notifier bound to one transaction. The
 * rows commit or roll back with the state transition; a duplicate event_id is skipped
 * (ON CONFLICT DO NOTHING), so a replay of the same transition stores one row.
 */
export function customerNotificationOutbox(
  tx: Prisma.TransactionClient,
): CustomerNotifier {
  return {
    async notify(...notices) {
      const data = notices
        .filter((notice): notice is CustomerNotice => notice !== undefined)
        .map((notice) => ({
          event_id: notice.eventId,
          notification_type: notice.type,
          subject_kind: notice.subject.kind,
          subject_id:
            notice.subject.kind === 'ORDER'
              ? notice.subject.orderId
              : notice.subject.transactionId,
          variables: { ...notice.variables },
        }));
      if (data.length === 0) return;
      await tx.notification_outbox.createMany({ data, skipDuplicates: true });
    },
  };
}

/** A claimed outbox row, as stored (validated again by the relay sender). */
export interface CustomerNotificationOutboxRow extends OutboxRelayRow {
  readonly eventId: string;
  readonly notificationType: string;
  readonly subjectKind: string;
  readonly subjectId: string;
  readonly variables: Prisma.JsonValue;
}

interface RawOutboxRow {
  readonly id: string;
  readonly event_id: string;
  readonly notification_type: string;
  readonly subject_kind: string;
  readonly subject_id: string;
  readonly variables: Prisma.JsonValue;
  readonly attempts: number;
}

/**
 * ordering.notification_outbox for the relay (C-3, C-5). The claim is one statement: due PENDING
 * rows are locked with FOR UPDATE SKIP LOCKED (a row another relay holds is skipped, never waited
 * on) and their next attempt is pushed past the lease, so a parallel Commerce instance does not
 * claim them again while they are being sent. Settling requires the row to be still PENDING.
 */
@Injectable()
export class PrismaCustomerNotificationOutboxStore implements OutboxRelayStore<CustomerNotificationOutboxRow> {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async claimDue(
    limit: number,
    leaseMs: number,
  ): Promise<readonly CustomerNotificationOutboxRow[]> {
    const rows = await this.prisma.$queryRaw<RawOutboxRow[]>`
      WITH due AS (
        SELECT id FROM ordering.notification_outbox
        WHERE status = 'PENDING' AND next_attempt_at <= now()
        ORDER BY next_attempt_at, id
        LIMIT ${Math.trunc(limit)}::int
        FOR UPDATE SKIP LOCKED
      )
      UPDATE ordering.notification_outbox o
      SET next_attempt_at = now() + (${Math.trunc(leaseMs)}::int * interval '1 millisecond')
      FROM due WHERE o.id = due.id
      RETURNING o.id, o.event_id, o.notification_type, o.subject_kind,
        o.subject_id::text AS subject_id, o.variables, o.attempts
    `;
    return rows.map((row) => ({
      id: row.id,
      eventId: row.event_id,
      notificationType: row.notification_type,
      subjectKind: row.subject_kind,
      subjectId: row.subject_id,
      variables: row.variables,
      attempts: Number(row.attempts),
    }));
  }

  async markSent(row: CustomerNotificationOutboxRow, sentAt: Date) {
    await this.prisma.notification_outbox.updateMany({
      where: { id: row.id, status: PENDING },
      data: { status: 'SENT', sent_at: sentAt, last_error: null },
    });
  }

  async markRetry(
    row: CustomerNotificationOutboxRow,
    retry: { attempts: number; nextAttemptAt: Date; error: string },
  ) {
    await this.prisma.notification_outbox.updateMany({
      where: { id: row.id, status: PENDING },
      data: {
        attempts: retry.attempts,
        next_attempt_at: retry.nextAttemptAt,
        last_error: retry.error,
      },
    });
  }

  async markFailed(
    row: CustomerNotificationOutboxRow,
    failure: { attempts: number; error: string },
  ) {
    await this.prisma.notification_outbox.updateMany({
      where: { id: row.id, status: PENDING },
      data: {
        status: 'FAILED',
        attempts: failure.attempts,
        last_error: failure.error,
      },
    });
  }

  async purgeSentBefore(before: Date): Promise<number> {
    const { count } = await this.prisma.notification_outbox.deleteMany({
      where: { status: 'SENT', sent_at: { lt: before } },
    });
    return count;
  }
}
