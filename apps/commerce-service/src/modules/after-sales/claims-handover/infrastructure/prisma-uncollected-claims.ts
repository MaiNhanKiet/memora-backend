import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  CLAIM_ACTION,
  CLAIM_ENTITY,
  lockClaim,
  recordClaim,
} from '../../../shared/claims/claim-log';
import {
  DAY_MS,
  dueReminder,
  REMINDER_DAYS,
} from '../../../shared/reminder-days';
import type { V3Client } from '../../../shared/v3-client';
import type { UncollectedClaims } from '../application/uncollected-claims.port';

/** Later ones wait for the next run. */
const AT_ONCE = 100;

@Injectable()
export class PrismaUncollectedClaims implements UncollectedClaims {
  constructor(private readonly prisma: PrismaService) {}

  async find(now: Date): Promise<string[]> {
    const rows = await readDue(this.prisma, now, Prisma.sql`TRUE`);
    return rows.map(({ id }) => id);
  }

  mark(
    claimId: string,
    clock: () => Date,
  ): ReturnType<UncollectedClaims['mark']> {
    return this.prisma.$transaction(async (tx) => {
      await lockClaim(tx, { id: claimId });
      const now = clock();
      const [row] = await readDue(tx, now, Prisma.sql`c.id = ${claimId}::uuid`);
      const day = row && dueReminder(row, now);
      if (day === undefined) return undefined;
      const { id, claim_code, requester_user_id, since } = row;
      await recordClaim(
        tx,
        id,
        [
          {
            action: CLAIM_ACTION.PICKUP_REMINDED,
            facts: { day, since: since.toISOString() },
          },
        ],
        { now },
      );
      return {
        day,
        claim: {
          id,
          code: claim_code,
          requesterId: requester_user_id,
          openFeeVnd: row.is_paid ? undefined : row.amount_vnd,
          since,
        },
      };
    });
  }
}

interface DueRow {
  id: string;
  claim_code: string;
  requester_user_id: string;
  amount_vnd: bigint;
  is_paid: boolean;
  since: Date;
}

/**
 * `since`: the last time it became ready; a ring that is ready again is counted from the start. The last day
 * that is over has no mark yet.
 */
function readDue(
  client: V3Client,
  now: Date,
  which: Prisma.Sql,
): Promise<DueRow[]> {
  const days = Prisma.join(
    REMINDER_DAYS.map(
      (day) =>
        Prisma.sql`WHEN r.since <= ${new Date(now.getTime() - day * DAY_MS)}::timestamptz THEN ${day}::int`,
    ).toReversed(),
    ' ',
  );
  return client.$queryRaw<DueRow[]>`
    WITH ready AS (
      SELECT c.id, c.claim_code, c.requester_user_id, c.amount_vnd,
        c.amount_vnd = 0 OR EXISTS (
          SELECT 1 FROM ordering.payments p
          WHERE p.id = c.payment_id AND p.status = 'SUCCEEDED') AS is_paid,
        date_trunc('milliseconds', COALESCE(
          (SELECT max(e.created_at) FROM platform.audit_events e
           WHERE e.entity_type = ${CLAIM_ENTITY} AND e.entity_id = c.id
             AND e.changes->'status'->>1 = 'READY_FOR_HANDOVER'),
          c.updated_at)) AS since
      FROM after_sales.claims c
      WHERE ${which} AND c.status = 'READY_FOR_HANDOVER')
    SELECT r.* FROM ready r
    CROSS JOIN LATERAL (SELECT CASE ${days} END AS day) d
    WHERE d.day IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM platform.audit_events e
        WHERE e.entity_type = ${CLAIM_ENTITY} AND e.entity_id = r.id
          AND e.action = ${CLAIM_ACTION.PICKUP_REMINDED}
          AND (e.changes->>'day')::int = d.day
          AND (e.changes->>'since')::timestamptz = r.since)
    ORDER BY r.since, r.id
    LIMIT ${AT_ONCE}`;
}
