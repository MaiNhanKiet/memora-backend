import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { AuditChanges } from '@app/contracts';
import { normalizeIp } from '@app/logger';
import {
  AUDIT_ACTION_MAX_LENGTH,
  AUDIT_CHANGES_MAX_BYTES,
  AUDIT_ENTITY_TYPE_MAX_LENGTH,
} from '../audit.constants';
import {
  AUDIT_REPOSITORY,
  type AuditEventInput,
  type AuditRepository,
} from './audit.repository';

/** The job can never be stored (retrying will not help). */
export class InvalidAuditJobError extends Error {
  constructor(reason: string) {
    super(`Invalid platform audit job: ${reason}`);
    this.name = 'InvalidAuditJobError';
  }
}

/**
 * Checks one `platform-audit` job (PlatformAuditJob contract). A missing auditId, time, action or
 * entity type fails it; an id that is not a UUID, an invalid IP and over-large changes are
 * dropped, so the event itself is not lost.
 */
export function toAuditEvent(
  data: unknown,
): AuditEventInput & { readonly id: string } {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new InvalidAuditJobError('payload');
  }
  const job = data as Record<string, unknown>;
  const id = uuid(job.auditId);
  if (id === undefined) throw new InvalidAuditJobError('auditId');
  const createdAt =
    typeof job.occurredAt === 'string' ? new Date(job.occurredAt) : undefined;
  if (createdAt === undefined || Number.isNaN(createdAt.getTime())) {
    throw new InvalidAuditJobError('occurredAt');
  }
  const action = text(job.action, AUDIT_ACTION_MAX_LENGTH);
  if (action === undefined) throw new InvalidAuditJobError('action');
  const entityType = text(job.entityType, AUDIT_ENTITY_TYPE_MAX_LENGTH);
  if (entityType === undefined) throw new InvalidAuditJobError('entityType');
  return {
    id,
    createdAt,
    action,
    entityType,
    actorUserId: uuid(job.actorUserId),
    entityId: uuid(job.entityId),
    changes: changes(job.changes),
    ipAddress: normalizeIp(job.ipAddress),
  };
}

@Injectable()
export class StoreAuditEventUseCase {
  constructor(
    @Inject(AUDIT_REPOSITORY)
    private readonly events: AuditRepository,
  ) {}

  /** Idempotent: a job delivered again finds its row and stores nothing. */
  execute(data: unknown): Promise<boolean> {
    return this.events.store(toAuditEvent(data));
  }
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed.slice(0, max);
}

function uuid(value: unknown): string | undefined {
  return isUUID(value) ? (value as string).toLowerCase() : undefined;
}

function changes(value: unknown): AuditChanges | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length === 0) return undefined;
  const size = Buffer.byteLength(JSON.stringify(record), 'utf8');
  return size > AUDIT_CHANGES_MAX_BYTES
    ? { truncated: true, originalBytes: size }
    : record;
}
