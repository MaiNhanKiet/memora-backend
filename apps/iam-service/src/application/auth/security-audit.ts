import {
  IAM_SECURITY_AUDIT_ENTITY_TYPE,
  PLATFORM_AUDIT_RESULT,
  PLATFORM_AUDIT_SOURCE,
  type PlatformAuditJob,
} from '@app/contracts';

export const SECURITY_AUDIT_ACTION = {
  LOGIN: 'login',
  REGISTER: 'register',
  PASSWORD_CHANGED: 'password_changed',
  ROLE_ASSIGNED: 'role_assigned',
  ROLE_REVOKED: 'role_revoked',
  ROLE_PERMISSION_GRANTED: 'role_permission_granted',
  ROLE_PERMISSION_REVOKED: 'role_permission_revoked',
  USER_STATUS_CHANGED: 'user_status_changed',
  GUEST_IDENTITY_LINKED: 'guest_identity_linked',
  PRIMARY_IDENTITY_CREATED: 'primary_identity_created',
  GOOGLE_ACCOUNT_LINKED: 'google_account_linked',
  GOOGLE_ACCOUNT_UNLINKED: 'google_account_unlinked',
} as const;

export type SecurityAuditAction =
  (typeof SECURITY_AUDIT_ACTION)[keyof typeof SECURITY_AUDIT_ACTION];

/**
 * Actions the user the event is about performed on their own account (or, for role
 * permission grants, the Admin recorded as the event user). For them the user is the actor.
 */
const SELF_ACTIONS: ReadonlySet<string> = new Set([
  SECURITY_AUDIT_ACTION.LOGIN,
  SECURITY_AUDIT_ACTION.REGISTER,
  SECURITY_AUDIT_ACTION.PASSWORD_CHANGED,
  SECURITY_AUDIT_ACTION.ROLE_PERMISSION_GRANTED,
  SECURITY_AUDIT_ACTION.ROLE_PERMISSION_REVOKED,
  SECURITY_AUDIT_ACTION.GUEST_IDENTITY_LINKED,
  SECURITY_AUDIT_ACTION.PRIMARY_IDENTITY_CREATED,
  SECURITY_AUDIT_ACTION.GOOGLE_ACCOUNT_LINKED,
  SECURITY_AUDIT_ACTION.GOOGLE_ACCOUNT_UNLINKED,
]);

const BLOCKED_METADATA_KEY =
  /(email|password|token|otp|cookie|secret|authorization|body)/i;
const SECRET_VALUE =
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One IAM security event. Since plan platform-audit B4 it goes to the shared
 * `platform.audit_logs` through the `platform-audit` queue, after the change it describes is
 * committed (the legacy `iam.security_audit_events` table was dropped on 2026-12-11).
 */
export interface SecurityAuditEvent {
  /** UUID chosen by IAM: the platform auditId (a resend never duplicates the row). */
  readonly id: string;
  /** The user the event is about. */
  readonly userId: string;
  readonly action: string;
  readonly outcome: string;
  readonly occurredAt: Date;
  /** Who performed it, when IAM knows and it is not the user themself. */
  readonly actorUserId?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** String metadata without e-mails, tokens, passwords or similar (same rule as before). */
export function safeSecurityAuditMetadata(
  metadata: Readonly<Record<string, unknown>> | undefined,
): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata ?? {})) {
    if (typeof value !== 'string') continue;
    if (BLOCKED_METADATA_KEY.test(key) || SECRET_VALUE.test(value)) continue;
    safe[key] = value;
  }
  return safe;
}

/**
 * Maps an IAM security event to the `platform-audit` job (plan B4): action = event type,
 * entity = the IAM user, result from the outcome, metadata = `outcome` + string `details`.
 */
export function toPlatformAuditJob(
  event: SecurityAuditEvent,
): PlatformAuditJob {
  const details = safeSecurityAuditMetadata(event.metadata);
  const actorUserId = [
    event.actorUserId,
    details.actorUserId,
    SELF_ACTIONS.has(event.action) ? event.userId : undefined,
  ].find((id): id is string => id !== undefined && UUID.test(id));
  return {
    auditId: event.id,
    source: PLATFORM_AUDIT_SOURCE.IAM,
    occurredAt: event.occurredAt.toISOString(),
    ...(actorUserId === undefined
      ? {}
      : { actorUserId: actorUserId.toLowerCase() }),
    action: event.action,
    entityType: IAM_SECURITY_AUDIT_ENTITY_TYPE,
    entityId: event.userId,
    resultStatus:
      event.outcome === 'success'
        ? PLATFORM_AUDIT_RESULT.SUCCESS
        : PLATFORM_AUDIT_RESULT.FAILURE,
    changeSummary: {},
    metadata: { outcome: event.outcome, details },
  };
}
