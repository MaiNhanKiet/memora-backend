import { Inject, Injectable } from '@nestjs/common';
import { isIP } from 'node:net';
import {
  PLATFORM_AUDIT_LIMITS,
  PLATFORM_AUDIT_RESULT,
  PLATFORM_AUDIT_SOURCE,
} from '@app/contracts';
import { AUDIT_JSON_MAX_BYTES } from '../audit.constants';
import {
  AUDIT_REPOSITORY,
  type AuditRepository,
  type StoreAuditEventInput,
} from './audit.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCES = new Set<string>(Object.values(PLATFORM_AUDIT_SOURCE));
const RESULTS = new Set<string>(Object.values(PLATFORM_AUDIT_RESULT));

/** The job can never be stored (retrying will not help). */
export class InvalidAuditJobError extends Error {
  constructor(reason: string) {
    super(`Invalid platform audit job: ${reason}`);
    this.name = 'InvalidAuditJobError';
  }
}

/**
 * Validates one `platform-audit` job (PlatformAuditJob contract) and maps it to a row.
 * Ids that are not UUIDs, an invalid IP and over-long text are dropped or cut instead of
 * failing the event; a missing auditId, action, entity type, time, source or result fails it.
 */
export function toStoreAuditEventInput(data: unknown): StoreAuditEventInput {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new InvalidAuditJobError('payload');
  }
  const job = data as Record<string, unknown>;
  const id = typeof job.auditId === 'string' ? job.auditId : '';
  if (!UUID.test(id)) throw new InvalidAuditJobError('auditId');
  const occurredAt =
    typeof job.occurredAt === 'string' ? new Date(job.occurredAt) : undefined;
  if (occurredAt === undefined || Number.isNaN(occurredAt.getTime())) {
    throw new InvalidAuditJobError('occurredAt');
  }
  if (typeof job.source !== 'string' || !SOURCES.has(job.source)) {
    throw new InvalidAuditJobError('source');
  }
  const action = text(job.action, PLATFORM_AUDIT_LIMITS.ACTION);
  if (action === undefined) throw new InvalidAuditJobError('action');
  const entityType = text(job.entityType, PLATFORM_AUDIT_LIMITS.ENTITY_TYPE);
  if (entityType === undefined) throw new InvalidAuditJobError('entityType');
  if (typeof job.resultStatus !== 'string' || !RESULTS.has(job.resultStatus)) {
    throw new InvalidAuditJobError('resultStatus');
  }

  return {
    id: id.toLowerCase(),
    createdAt: occurredAt,
    actorUserId: uuid(job.actorUserId),
    actorCustomerIdentityId: uuid(job.actorCustomerIdentityId),
    action,
    entityType,
    entityId: uuid(job.entityId),
    requestId: text(job.requestId, PLATFORM_AUDIT_LIMITS.REQUEST_ID),
    traceId: text(job.traceId, PLATFORM_AUDIT_LIMITS.TRACE_ID),
    resultStatus: job.resultStatus,
    changeSummaryJson: jsonRecord(job.changeSummary),
    metadataJson: {
      ...jsonRecord(job.metadata),
      source: job.source,
    },
    ipAddress: ip(job.ipAddress),
    userAgent: text(job.userAgent, PLATFORM_AUDIT_LIMITS.USER_AGENT),
  };
}

@Injectable()
export class StoreAuditEventUseCase {
  constructor(
    @Inject(AUDIT_REPOSITORY)
    private readonly auditRepository: AuditRepository,
  ) {}

  /** Idempotent: a job delivered again finds its row and stores nothing. */
  execute(data: unknown): Promise<boolean> {
    return this.auditRepository.storeAuditEvent(toStoreAuditEventInput(data));
  }
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed.slice(0, max);
}

function uuid(value: unknown): string | undefined {
  return typeof value === 'string' && UUID.test(value)
    ? value.toLowerCase()
    : undefined;
}

function ip(value: unknown): string | undefined {
  return typeof value === 'string' && isIP(value) !== 0 ? value : undefined;
}

function jsonRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  const record = value as Record<string, unknown>;
  const size = Buffer.byteLength(JSON.stringify(record), 'utf8');
  return size > AUDIT_JSON_MAX_BYTES
    ? { truncated: true, originalBytes: size }
    : record;
}
