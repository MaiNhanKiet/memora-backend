import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { lockDesign } from '../../../shared/ring-designs/lock-design';
import type { V3Client } from '../../../shared/v3-client';
import type { OverdueQuotes } from '../application/overdue-quotes.port';
import type { QuoteRequest } from '../domain/quote-request';
import { loadRequests } from './quote-request-rows';
import { STAGED_REQUESTS } from './staged-requests';

/** Later ones wait for the next run. */
const AT_ONCE = 100;
const ENTITY = 'quote_requests';
const ACTION = 'QUOTE_REQUEST_OVERDUE';

@Injectable()
export class PrismaOverdueQuotes implements OverdueQuotes {
  constructor(private readonly prisma: PrismaService) {}

  async find(before: Date): Promise<string[]> {
    const rows = await readUntold(this.prisma, before, Prisma.sql`TRUE`);
    return rows.map(({ id }) => id);
  }

  mark(requestId: string, before: Date): Promise<QuoteRequest | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const which = Prisma.sql`id = ${requestId}::uuid`;
      const [found] = await readUntold(tx, before, which);
      if (!found) return undefined;
      await lockDesign(tx, undefined, found.ring_design_id);
      // Again, now that nobody else can change it.
      const [late] = await readUntold(tx, before, which);
      if (!late) return undefined;
      await recordAudit(tx, {
        action: ACTION,
        entityType: ENTITY,
        entityId: requestId,
        changes: { waiting_since: late.waiting_since.toISOString() },
      });
      const [request] = await loadRequests(tx, { id: requestId });
      return request;
    });
  }
}

interface UntoldRow {
  id: string;
  ring_design_id: string;
  waiting_since: Date;
}

/** Each wait has its own mark: a request whose customer asks for a new price is told again. */
function readUntold(
  client: V3Client,
  before: Date,
  which: Prisma.Sql,
): Promise<UntoldRow[]> {
  return client.$queryRaw<UntoldRow[]>`
    SELECT id, ring_design_id, waiting_since
    FROM (${STAGED_REQUESTS}) AS staged
    WHERE ${which}
      AND stage IN ('WAITING_REVIEW', 'WAITING_PRICE')
      AND design_status <> 'ORDERED'
      AND waiting_since < ${before}
      AND NOT EXISTS (
        SELECT 1 FROM platform.audit_events e
        WHERE e.entity_type = ${ENTITY} AND e.entity_id = staged.id
          AND e.action = ${ACTION}
          AND (e.changes->>'waiting_since')::timestamptz
            = date_trunc('milliseconds', waiting_since))
    ORDER BY waiting_since, id
    LIMIT ${AT_ONCE}`;
}
