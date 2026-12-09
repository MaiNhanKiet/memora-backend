import type { AuditLogItem, PublicUserMessage } from '@app/contracts';
import type { AdminUserResponseDto } from '../dto/response/admin-user.response.dto';
import type { SecurityAuditEventResponseDto } from '../dto/response/security-audit-event.response.dto';

export function toAdminUserResponse(
  user: PublicUserMessage,
): AdminUserResponseDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    status: user.status,
    authProvider: user.authProvider,
    ...(user.emailVerifiedAt === undefined
      ? {}
      : { emailVerifiedAt: user.emailVerifiedAt }),
    ...(user.lastLoginAt === undefined
      ? {}
      : { lastLoginAt: user.lastLoginAt }),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    ...(user.accountType === undefined
      ? {}
      : { accountType: user.accountType, roleCodes: user.roleCodes ?? [] }),
  };
}

/**
 * One IAM security event read from platform.audit_logs (plan platform-audit B4), in the response
 * shape the route had when IAM served it: `outcome` and the string `details` come from the
 * metadata the IAM producer wrote.
 */
export function toSecurityAuditEventFromAuditLog(
  item: AuditLogItem,
): SecurityAuditEventResponseDto {
  const metadata = readRecord(item.metadataJson);
  const outcome =
    typeof metadata.outcome === 'string'
      ? metadata.outcome
      : item.resultStatus === 'SUCCESS'
        ? 'success'
        : 'failure';
  return {
    id: item.id,
    action: item.action,
    outcome,
    createdAt: item.createdAt,
    metadata: stringEntries(metadata.details),
  };
}

function readRecord(value: string | undefined): Record<string, unknown> {
  if (value === undefined || value.length === 0) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function stringEntries(value: unknown): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const metadata: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') {
      metadata[key] = entry;
    }
  }
  return metadata;
}
