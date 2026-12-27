import type { AuditChanges, PlatformAuditJob } from '@app/contracts';

export const SECURITY_AUDIT_ACTION = {
  LOGIN: 'LOGIN',
  REGISTER: 'REGISTER',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  ROLE_ASSIGNED: 'ROLE_ASSIGNED',
  ROLE_REVOKED: 'ROLE_REVOKED',
  ROLE_PERMISSION_GRANTED: 'ROLE_PERMISSION_GRANTED',
  ROLE_PERMISSION_REVOKED: 'ROLE_PERMISSION_REVOKED',
  USER_STATUS_CHANGED: 'USER_STATUS_CHANGED',
  USER_PROFILE_UPDATED: 'USER_PROFILE_UPDATED',
  PHONE_VERIFIED: 'PHONE_VERIFIED',
  GUEST_PROFILE_MERGED: 'GUEST_PROFILE_MERGED',
  GOOGLE_ACCOUNT_LINKED: 'GOOGLE_ACCOUNT_LINKED',
  GOOGLE_ACCOUNT_UNLINKED: 'GOOGLE_ACCOUNT_UNLINKED',
} as const;

export type SecurityAuditAction =
  (typeof SECURITY_AUDIT_ACTION)[keyof typeof SECURITY_AUDIT_ACTION];

/** Without another actor, the user did these to their own account. The rest: the system did it. */
const SELF_ACTIONS: ReadonlySet<SecurityAuditAction> = new Set([
  SECURITY_AUDIT_ACTION.LOGIN,
  SECURITY_AUDIT_ACTION.REGISTER,
  SECURITY_AUDIT_ACTION.PASSWORD_CHANGED,
  SECURITY_AUDIT_ACTION.PHONE_VERIFIED,
  SECURITY_AUDIT_ACTION.GUEST_PROFILE_MERGED,
  SECURITY_AUDIT_ACTION.GOOGLE_ACCOUNT_LINKED,
  SECURITY_AUDIT_ACTION.GOOGLE_ACCOUNT_UNLINKED,
]);

const BLOCKED_KEY =
  /(email|phone|password|token|otp|cookie|secret|authorization|body)/i;
const SECRET_VALUE =
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/i;

/** One important IAM action, recorded after its change is committed. */
export type SecurityAuditInput = {
  readonly action: SecurityAuditAction;
  /** Who did it, when it is not the user the event is about. */
  readonly actorUserId?: string;
  /** Before and after, or plain facts. Never an email, a phone number or a secret. */
  readonly changes?: AuditChanges;
} & (
  | { readonly userId: string; readonly roleId?: undefined }
  /** Permissions of a role: the role is what changed. */
  | { readonly roleId: string; readonly userId?: undefined }
);

/** A last net: drops a key or a value that looks like personal data or a secret. */
export function safeAuditChanges(
  changes: AuditChanges | undefined,
): AuditChanges | undefined {
  const entries = Object.entries(changes ?? {}).filter(
    ([key, value]) =>
      !BLOCKED_KEY.test(key) && !SECRET_VALUE.test(JSON.stringify(value)),
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

export function toPlatformAuditJob(
  input: SecurityAuditInput,
  event: {
    /** Chosen by IAM: a job sent twice never makes a second row. */
    readonly auditId: string;
    readonly occurredAt: Date;
    readonly ipAddress?: string;
  },
): PlatformAuditJob {
  const actorUserId =
    input.actorUserId ??
    (SELF_ACTIONS.has(input.action) ? input.userId : undefined);
  const changes = safeAuditChanges(input.changes);
  return {
    auditId: event.auditId,
    occurredAt: event.occurredAt.toISOString(),
    ...(actorUserId !== undefined && { actorUserId }),
    action: input.action,
    entityType: input.roleId === undefined ? 'users' : 'roles',
    entityId: input.roleId ?? input.userId,
    ...(changes !== undefined && { changes }),
    ...(event.ipAddress !== undefined && { ipAddress: event.ipAddress }),
  };
}
