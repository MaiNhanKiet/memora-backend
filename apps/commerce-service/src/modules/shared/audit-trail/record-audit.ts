import type { Prisma } from '../../../../generated/prisma/client';

export interface AuditEntry {
  /** Absent: the system did it, for example PayOS or a timer. */
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  /** `{ field: [before, after] }`, never a secret or a full record. */
  changes?: Prisma.InputJsonObject;
  /** For entries whose order matters, also inside one transaction. Absent: when the transaction began. */
  at?: Date;
}

/**
 * Writes one row of the audit log in the caller's transaction, so the change
 * and its trace are saved together or not at all.
 */
export async function recordAudit(
  tx: Prisma.TransactionClient,
  entry: AuditEntry,
): Promise<void> {
  await tx.audit_events.create({
    data: {
      actor_user_id: entry.actorUserId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      changes: entry.changes,
      created_at: entry.at,
    },
  });
}

/** For what others may tell again and again: the same row is written once. */
export async function recordAuditOnce(
  tx: Prisma.TransactionClient,
  entry: AuditEntry & { changes: Prisma.InputJsonObject },
): Promise<void> {
  const known = await tx.audit_events.findFirst({
    where: {
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      action: entry.action,
      changes: { equals: entry.changes },
    },
    select: { id: true },
  });
  if (!known) await recordAudit(tx, entry);
}
