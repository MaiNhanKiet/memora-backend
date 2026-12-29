import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  CLAIM_ACTION,
  CLAIM_ENTITY,
  lockClaim,
  recordClaim,
} from '../../../shared/claims/claim-log';
import type { V3Client } from '../../../shared/v3-client';
import type {
  OverdueClaim,
  OverdueClaims,
} from '../application/overdue-claims.port';

/** Later ones wait for the next run. */
const AT_ONCE = 100;

@Injectable()
export class PrismaOverdueClaims implements OverdueClaims {
  constructor(private readonly prisma: PrismaService) {}

  async find(now: Date): Promise<string[]> {
    const rows = await readUntold(this.prisma, now, Prisma.sql`TRUE`);
    return rows.map(({ id }) => id);
  }

  mark(claimId: string, clock: () => Date): Promise<OverdueClaim | undefined> {
    return this.prisma.$transaction(async (tx) => {
      await lockClaim(tx, { id: claimId });
      const [claim] = await readUntold(
        tx,
        clock(),
        Prisma.sql`c.id = ${claimId}::uuid`,
      );
      if (!claim) return undefined;
      const { id, claim_code, due_at } = claim;
      await recordClaim(
        tx,
        id,
        [
          {
            action: CLAIM_ACTION.OVERDUE,
            facts: { due_at: due_at.toISOString() },
          },
        ],
        { now: clock() },
      );
      return { id, code: claim_code, dueAt: due_at };
    });
  }
}

interface UntoldRow {
  id: string;
  claim_code: string;
  due_at: Date;
}

/** Each due time has its own mark: a claim that got a new one is told again. */
function readUntold(
  client: V3Client,
  now: Date,
  which: Prisma.Sql,
): Promise<UntoldRow[]> {
  return client.$queryRaw<UntoldRow[]>`
    SELECT c.id, c.claim_code, c.due_at
    FROM after_sales.claims c
    WHERE ${which}
      AND c.status NOT IN ('CLOSED', 'REJECTED', 'CANCELLED')
      AND c.due_at < ${now}
      AND NOT EXISTS (
        SELECT 1 FROM platform.audit_events e
        WHERE e.entity_type = ${CLAIM_ENTITY} AND e.entity_id = c.id
          AND e.action = ${CLAIM_ACTION.OVERDUE}
          AND (e.changes->>'due_at')::timestamptz
            = date_trunc('milliseconds', c.due_at))
    ORDER BY c.due_at, c.id
    LIMIT ${AT_ONCE}`;
}
