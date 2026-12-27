import type { Prisma } from '../../../../../generated/prisma/client';
import type { AuditEventInput } from '../application/audit.repository';

/**
 * The `platform.audit_events` row of an event. Exported so another platform repository can write
 * its event in the transaction of the change it describes.
 */
export function auditEventData(
  event: AuditEventInput,
): Prisma.audit_eventsUncheckedCreateInput {
  return {
    ...(event.id !== undefined && { id: event.id }),
    ...(event.createdAt !== undefined && { created_at: event.createdAt }),
    actor_user_id: event.actorUserId ?? null,
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId ?? null,
    ...(event.changes !== undefined && {
      changes: event.changes as Prisma.InputJsonValue,
    }),
    ip_address: event.ipAddress ?? null,
  };
}
