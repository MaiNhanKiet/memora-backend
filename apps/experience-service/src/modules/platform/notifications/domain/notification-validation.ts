import {
  NOTIFICATION_DEDUPE_KEY_PATTERN,
  NOTIFICATION_MAX_SCHEDULE_DAYS,
  NOTIFICATION_MAX_URL_VARIABLE_LENGTH,
  NOTIFICATION_MAX_VARIABLE_LENGTH,
  NOTIFICATION_MAX_VARIABLES,
  NOTIFICATION_TYPES,
  NOTIFICATION_VARIABLE_KEY_PATTERN,
  type EnqueueNotificationRequest,
  type NotificationType,
} from '@app/contracts';
import {
  NotificationDomainError,
  NotificationReason,
} from './notification-domain.error';
import { isEmailDelivered } from './notification-inbox-policy';

const EMAIL_PATTERN =
  /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_8601_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const MS_PER_DAY = 86_400_000;

export const EMAIL_MAX_LENGTH = 254;
export const REFERENCE_TYPE_MAX_LENGTH = 40;

export interface ValidatedEnqueueInput {
  readonly dedupeKey: string;
  readonly type: NotificationType;
  /** Undefined for inbox-only types (no EMAIL delivery), whatever the caller sent. */
  readonly recipientEmail: string | undefined;
  readonly recipientUserId: string | undefined;
  readonly recipientCustomerIdentityId: string | undefined;
  readonly referenceType: string | undefined;
  readonly referenceId: string | undefined;
  readonly variables: Readonly<Record<string, string>>;
  /** Never in the past: an empty or past value becomes `now`. */
  readonly scheduledAt: Date;
}

function invalid(reason: string): NotificationDomainError {
  return new NotificationDomainError('INVALID', reason);
}

/** Proto3 sends an empty string for an absent optional field. */
function text(value: string | undefined | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function validateEnqueueRequest(
  request: EnqueueNotificationRequest,
  now: Date,
): ValidatedEnqueueInput {
  const dedupeKey = text(request.dedupeKey);
  if (!NOTIFICATION_DEDUPE_KEY_PATTERN.test(dedupeKey)) {
    throw invalid(NotificationReason.INVALID_DEDUPE_KEY);
  }

  const type = text(request.notificationType);
  if (!(NOTIFICATION_TYPES as readonly string[]).includes(type)) {
    throw invalid(NotificationReason.INVALID_TYPE);
  }

  const emailDelivered = isEmailDelivered(type);
  const recipientEmail = emailDelivered
    ? text(request.recipientEmail)
    : undefined;
  if (
    recipientEmail !== undefined &&
    (recipientEmail.length > EMAIL_MAX_LENGTH ||
      !EMAIL_PATTERN.test(recipientEmail))
  ) {
    throw invalid(NotificationReason.INVALID_EMAIL);
  }

  const recipientUserId = optionalUuid(
    request.recipientUserId,
    NotificationReason.INVALID_USER_ID,
  );
  const recipientCustomerIdentityId = optionalUuid(
    request.recipientCustomerIdentityId,
    NotificationReason.INVALID_CUSTOMER_IDENTITY_ID,
  );
  // Inbox-only: no email and no account recipient would store a row nobody can see.
  if (
    !emailDelivered &&
    recipientUserId === undefined &&
    recipientCustomerIdentityId === undefined
  ) {
    throw invalid(NotificationReason.MISSING_RECIPIENT);
  }

  const referenceType = text(request.referenceType) || undefined;
  if (
    referenceType !== undefined &&
    (referenceType.length > REFERENCE_TYPE_MAX_LENGTH ||
      CONTROL_CHARS.test(referenceType))
  ) {
    throw invalid(NotificationReason.INVALID_REFERENCE);
  }
  const referenceId = optionalUuid(
    request.referenceId,
    NotificationReason.INVALID_REFERENCE,
  );

  return {
    dedupeKey,
    type: type as NotificationType,
    recipientEmail,
    recipientUserId,
    recipientCustomerIdentityId,
    referenceType,
    referenceId,
    variables: validateVariables(request.variables),
    scheduledAt: parseSchedule(request.scheduledAt, now),
  };
}

function optionalUuid(
  value: string | undefined | null,
  reason: string,
): string | undefined {
  const trimmed = text(value);
  if (trimmed === '') {
    return undefined;
  }
  if (!UUID_PATTERN.test(trimmed)) {
    throw invalid(reason);
  }
  return trimmed.toLowerCase();
}

function validateVariables(
  variables: Record<string, string> | undefined | null,
): Record<string, string> {
  const entries = Object.entries(variables ?? {});
  if (entries.length > NOTIFICATION_MAX_VARIABLES) {
    throw invalid(NotificationReason.INVALID_VARIABLES);
  }
  const result: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (
      !NOTIFICATION_VARIABLE_KEY_PATTERN.test(key) ||
      typeof value !== 'string' ||
      value.length >
        (key === 'downloadUrl'
          ? NOTIFICATION_MAX_URL_VARIABLE_LENGTH
          : NOTIFICATION_MAX_VARIABLE_LENGTH) ||
      CONTROL_CHARS.test(value)
    ) {
      throw invalid(NotificationReason.INVALID_VARIABLES);
    }
    result[key] = value.trim();
  }
  return result;
}

function parseSchedule(value: string | undefined | null, now: Date): Date {
  const trimmed = text(value);
  if (trimmed === '') {
    return now;
  }
  const parsed = new Date(trimmed);
  if (!ISO_8601_PATTERN.test(trimmed) || Number.isNaN(parsed.getTime())) {
    throw invalid(NotificationReason.INVALID_SCHEDULE);
  }
  if (
    parsed.getTime() - now.getTime() >
    NOTIFICATION_MAX_SCHEDULE_DAYS * MS_PER_DAY
  ) {
    throw invalid(NotificationReason.INVALID_SCHEDULE);
  }
  return parsed.getTime() < now.getTime() ? now : parsed;
}
