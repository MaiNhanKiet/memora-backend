/**
 * Contract of the `platform-audit` BullMQ queue. Producer: a service that did something worth
 * keeping (today IAM). Consumer: Experience, which owns `platform.audit_events`. The job id is
 * `auditId`, which is also the row id, so a job sent twice never writes two rows.
 */
export const PLATFORM_AUDIT_QUEUE = 'platform-audit';
export const PLATFORM_AUDIT_JOB_NAME = 'record';
/** Infrastructure failures (database) only; an invalid job fails at once. */
export const PLATFORM_AUDIT_JOB_ATTEMPTS = 5;
export const PLATFORM_AUDIT_JOB_BACKOFF_MS = 5_000;
/** Failed jobs stay in Redis for inspection, bounded so an outage cannot fill it. */
export const PLATFORM_AUDIT_FAILED_JOBS_KEPT = 10_000;

/** `{ "status": ["ACTIVE", "LOCKED"] }`: before and after. Or a plain fact: `{ "method": "google" }`. */
export type AuditChanges = Readonly<Record<string, unknown>>;

/**
 * One important action. Never a password, PIN, code, token, email address, phone number,
 * fingerprint or Memory content (PLA-05): name the field that changed instead of its value.
 */
export interface PlatformAuditJob {
  /** UUID chosen by the producer: BullMQ job id and `audit_events.id`. */
  readonly auditId: string;
  /** ISO-8601 time of the action; becomes `created_at`. */
  readonly occurredAt: string;
  /** Absent: the system did it. */
  readonly actorUserId?: string;
  /** Upper case, for example ROLE_ASSIGNED. */
  readonly action: string;
  /** Table name, for example users. */
  readonly entityType: string;
  readonly entityId?: string;
  readonly changes?: AuditChanges;
  readonly ipAddress?: string;
}

/** BullMQ `add` options shared by every producer of the queue. */
export function platformAuditJobOptions(auditId: string): {
  jobId: string;
  attempts: number;
  backoff: { type: 'exponential'; delay: number };
  removeOnComplete: true;
  removeOnFail: { count: number };
} {
  return {
    jobId: auditId,
    attempts: PLATFORM_AUDIT_JOB_ATTEMPTS,
    backoff: { type: 'exponential', delay: PLATFORM_AUDIT_JOB_BACKOFF_MS },
    removeOnComplete: true,
    removeOnFail: { count: PLATFORM_AUDIT_FAILED_JOBS_KEPT },
  };
}
