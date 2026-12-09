/**
 * Contract of the `platform-audit` BullMQ queue (plan platform-audit-and-configurations B2, B4).
 * Producers: API Gateway (write requests) and IAM (security events). Consumer: Experience,
 * which owns `platform.audit_logs`. The job id is `auditId`, which is also the row id, so a
 * job sent twice never writes two rows.
 */
export const PLATFORM_AUDIT_QUEUE = 'platform-audit';
export const PLATFORM_AUDIT_JOB_NAME = 'record';
/** Infrastructure failures (database) only; an invalid job fails at once. */
export const PLATFORM_AUDIT_JOB_ATTEMPTS = 5;
export const PLATFORM_AUDIT_JOB_BACKOFF_MS = 5_000;
/** Failed jobs stay in Redis for inspection, bounded so an outage cannot fill it. */
export const PLATFORM_AUDIT_FAILED_JOBS_KEPT = 10_000;

export const PLATFORM_AUDIT_RESULT = {
  SUCCESS: 'SUCCESS',
  FAILURE: 'FAILURE',
} as const;
export type PlatformAuditResult =
  (typeof PLATFORM_AUDIT_RESULT)[keyof typeof PLATFORM_AUDIT_RESULT];

export const PLATFORM_AUDIT_SOURCE = {
  GATEWAY: 'gateway',
  IAM: 'iam',
} as const;
export type PlatformAuditSource =
  (typeof PLATFORM_AUDIT_SOURCE)[keyof typeof PLATFORM_AUDIT_SOURCE];

/** `entity_type` of IAM security events; `entity_id` is the user the event is about. */
export const IAM_SECURITY_AUDIT_ENTITY_TYPE = 'iam_user';

/** Column limits of `platform.audit_logs`. */
export const PLATFORM_AUDIT_LIMITS = {
  ACTION: 100,
  ENTITY_TYPE: 50,
  REQUEST_ID: 120,
  TRACE_ID: 120,
  USER_AGENT: 500,
  /** Redacted request body kept in `change_summary_json`. */
  CHANGE_SUMMARY_BYTES: 4096,
} as const;

export interface PlatformAuditJob {
  /** UUID chosen by the producer: BullMQ job id and `audit_logs.id`. */
  readonly auditId: string;
  readonly source: PlatformAuditSource;
  /** ISO-8601 time of the action; becomes `created_at`. */
  readonly occurredAt: string;
  readonly actorUserId?: string;
  readonly actorCustomerIdentityId?: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string;
  readonly requestId?: string;
  readonly traceId?: string;
  readonly resultStatus: PlatformAuditResult;
  /** Already redacted by the producer. */
  readonly changeSummary?: Record<string, unknown>;
  /** Never contains secrets, raw paths, query strings or headers. */
  readonly metadata?: Record<string, unknown>;
  readonly ipAddress?: string;
  readonly userAgent?: string;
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
