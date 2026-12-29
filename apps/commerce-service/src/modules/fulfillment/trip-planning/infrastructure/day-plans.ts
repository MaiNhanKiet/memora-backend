import type { NoTripCause } from '@app/contracts';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import type { Prisma } from '../../../../../generated/prisma/client';
import type { V3Client } from '../../../shared/v3-client';

/** That a day is planned is written nowhere but in the audit log: a day is not a row of its own. */
const PLANNED = {
  action: 'DELIVERY_DAY_PLANNED',
  entityType: 'delivery_days',
};

const ofDay = (date: string) => ({
  action: PLANNED.action,
  entity_type: PLANNED.entityType,
  changes: { path: ['date'], equals: date },
});

export async function isPlanned(db: V3Client, date: string): Promise<boolean> {
  const plan = await db.audit_events.findFirst({
    where: ofDay(date),
    select: { id: true },
  });
  return plan !== null;
}

/** By delivery, what the last plan had no place for. Undefined: the day is not planned. */
export async function lastLeftOut(
  db: V3Client,
  date: string,
): Promise<ReadonlyMap<string, NoTripCause> | undefined> {
  const plan = await db.audit_events.findFirst({
    where: ofDay(date),
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { changes: true },
  });
  if (!plan) return undefined;
  const { left_out: leftOut = {} } = (plan.changes ?? {}) as {
    left_out?: Record<string, NoTripCause>;
  };
  return new Map(Object.entries(leftOut));
}

export async function recordPlan(
  tx: Prisma.TransactionClient,
  {
    date,
    tripCodes,
    leftOut,
    actorUserId,
  }: {
    readonly date: string;
    readonly tripCodes: readonly string[];
    readonly leftOut: ReadonlyMap<string, NoTripCause>;
    readonly actorUserId: string | undefined;
  },
): Promise<void> {
  await recordAudit(tx, {
    ...PLANNED,
    actorUserId,
    changes: {
      date,
      trips: [...tripCodes],
      left_out: Object.fromEntries(leftOut),
    },
  });
}
