import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import type { V3Client } from '../../../shared/v3-client';
import { CLAIM_ACTION } from '../../claims-shared/domain/stored-claim';
import { CLAIM_ENTITY } from '../../claims-shared/infrastructure/claim-rows';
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
      await tx.$queryRaw`
        SELECT id FROM after_sales.claims
        WHERE id = ${claimId}::uuid FOR UPDATE`;
      const [claim] = await readUntold(
        tx,
        clock(),
        Prisma.sql`c.id = ${claimId}::uuid`,
      );
      if (!claim) return undefined;
      const { id, claim_code, due_at, last_at } = claim;
      await recordAudit(tx, {
        action: CLAIM_ACTION.OVERDUE,
        entityType: CLAIM_ENTITY,
        entityId: id,
        changes: { due_at: due_at.toISOString() },
        at: new Date(
          Math.max(clock().getTime(), (last_at?.getTime() ?? 0) + 1),
        ),
      });
      return { id, code: claim_code, dueAt: due_at };
    });
  }
}

interface UntoldRow {
  id: string;
  claim_code: string;
  due_at: Date;
  last_at: Date | null;
}

/** Each due time has its own mark: a claim that got a new one is told again. */
function readUntold(
  client: V3Client,
  now: Date,
  which: Prisma.Sql,
): Promise<UntoldRow[]> {
  return client.$queryRaw<UntoldRow[]>`
    SELECT c.id, c.claim_code, c.due_at,
      (SELECT max(e.created_at) FROM platform.audit_events e
        WHERE e.entity_type = ${CLAIM_ENTITY} AND e.entity_id = c.id) AS last_at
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
