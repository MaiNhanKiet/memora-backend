import {
  NOTIFICATION_EVENT_KEY_PATTERN,
  NOTIFICATION_MAX_VARIABLES,
  NOTIFICATION_MAX_VARIABLE_LENGTH,
  NOTIFICATION_TYPES,
  NOTIFICATION_VARIABLE_KEY_PATTERN,
  type EnqueueNotificationRequest,
  type NotificationEmailStatus,
  type NotificationType,
} from '@app/contracts';
import {
  NOTIFICATION_CATALOG,
  type NotificationDefinition,
  type NotificationFacts,
} from './notification-catalog';

export const NOTIFICATION_TITLE_MAX_LENGTH = 200;

/** Relative path only: one leading `/`, no scheme, no backslash, no whitespace. */
const ACTION_PATH_PATTERN = /^\/(?!\/)[A-Za-z0-9\-._~%/?#=&:@+,;]*$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLE_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,49}$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export const NOTIFICATION_REASONS = {
  INVALID_EVENT_KEY: 'NOTIFICATION_INVALID_EVENT_KEY',
  INVALID_TYPE: 'NOTIFICATION_INVALID_TYPE',
  /** Not exactly one of a user id and a role code. */
  INVALID_RECIPIENT: 'NOTIFICATION_INVALID_RECIPIENT',
  INVALID_VARIABLES: 'NOTIFICATION_INVALID_VARIABLES',
  MISSING_VARIABLE: 'NOTIFICATION_MISSING_VARIABLE',
  INVALID_ATTACHMENT: 'NOTIFICATION_INVALID_ATTACHMENT',
  INVALID_ACTION_PATH: 'NOTIFICATION_INVALID_ACTION_PATH',
  /** The event key was already used for another type. */
  EVENT_KEY_CONFLICT: 'NOTIFICATION_EVENT_KEY_CONFLICT',
  RECIPIENT_NOT_FOUND: 'NOTIFICATION_RECIPIENT_NOT_FOUND',
  NOT_FOUND: 'NOTIFICATION_NOT_FOUND',
} as const;

/** The caller sent something that can never become a notice. */
export class InvalidNotificationError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'InvalidNotificationError';
  }
}

export type NotificationRecipient =
  { readonly userId: string } | { readonly roleCode: string };

/** One event, ready to be stored for each of its recipients. */
export interface NotificationDraft {
  readonly eventKey: string;
  readonly notificationType: NotificationType;
  readonly title: string;
  readonly body: string;
  readonly actionPath: string | undefined;
  /** For the email only; undefined when it has none. */
  readonly facts?: NotificationFacts;
  /** `assets.id` of the file that goes with the email. */
  readonly attachmentAssetId?: string;
  /** PENDING: the email job sends it. */
  readonly emailStatus: NotificationEmailStatus;
}

export function parseNotificationRequest(request: EnqueueNotificationRequest): {
  readonly recipient: NotificationRecipient;
  readonly draft: NotificationDraft;
} {
  const eventKey = text(request.eventKey);
  if (!NOTIFICATION_EVENT_KEY_PATTERN.test(eventKey)) {
    throw new InvalidNotificationError(NOTIFICATION_REASONS.INVALID_EVENT_KEY);
  }
  const type = text(request.notificationType);
  if (!isNotificationType(type)) {
    throw new InvalidNotificationError(NOTIFICATION_REASONS.INVALID_TYPE);
  }
  const recipient = parseRecipient(request);
  const variables = parseVariables(request.variables);
  const definition = NOTIFICATION_CATALOG[type];
  assertVariables(definition, variables);
  const actionPath = variables.actionPath || undefined;
  if (actionPath !== undefined && !ACTION_PATH_PATTERN.test(actionPath)) {
    throw new InvalidNotificationError(
      NOTIFICATION_REASONS.INVALID_ACTION_PATH,
    );
  }
  const attachmentAssetId = request.attachmentAssetId?.toLowerCase();
  if (attachmentAssetId && !UUID_PATTERN.test(attachmentAssetId)) {
    throw new InvalidNotificationError(NOTIFICATION_REASONS.INVALID_ATTACHMENT);
  }
  const hasEmail = sendsEmail(type, variables);
  return {
    recipient,
    draft: {
      eventKey,
      notificationType: type,
      ...noticeText(type, variables),
      actionPath,
      ...(hasEmail && attachmentAssetId && { attachmentAssetId }),
      emailStatus: hasEmail ? 'PENDING' : 'NONE',
    },
  };
}

export function noticeText(
  type: NotificationType,
  variables: Readonly<Record<string, string>>,
): Pick<NotificationDraft, 'title' | 'body' | 'facts'> {
  const { title, body, facts } = NOTIFICATION_CATALOG[type];
  return {
    title: truncate(title(variables)),
    body: body(variables)
      .filter((line) => line !== '')
      .join(' '),
    ...(facts !== undefined &&
      sendsEmail(type, variables) && { facts: facts(variables) }),
  };
}

export function sendsEmail(
  type: NotificationType,
  variables: Readonly<Record<string, string>>,
): boolean {
  const { email } = NOTIFICATION_CATALOG[type];
  return typeof email === 'function' ? email(variables) : email;
}

function assertVariables(
  definition: NotificationDefinition,
  variables: Readonly<Record<string, string>>,
): void {
  const required = [
    ...definition.required,
    ...(definition.requiredFor?.(variables) ?? []),
  ];
  if (required.some((key) => !variables[key])) {
    throw new InvalidNotificationError(NOTIFICATION_REASONS.MISSING_VARIABLE);
  }
  const wrongChoice = Object.entries(definition.choices ?? {}).some(
    ([key, values]) => variables[key] && !values.includes(variables[key]),
  );
  if (wrongChoice) {
    throw new InvalidNotificationError(NOTIFICATION_REASONS.INVALID_VARIABLES);
  }
}

export function isNotificationType(value: string): value is NotificationType {
  return (NOTIFICATION_TYPES as readonly string[]).includes(value);
}

function parseRecipient(
  request: EnqueueNotificationRequest,
): NotificationRecipient {
  const userId = text(request.userId);
  const roleCode = text(request.roleCode);
  if (UUID_PATTERN.test(userId) && roleCode === '') {
    return { userId: userId.toLowerCase() };
  }
  if (ROLE_CODE_PATTERN.test(roleCode) && userId === '') {
    return { roleCode };
  }
  throw new InvalidNotificationError(NOTIFICATION_REASONS.INVALID_RECIPIENT);
}

function parseVariables(
  variables: Record<string, string> | undefined | null,
): Record<string, string> {
  const entries = Object.entries(variables ?? {});
  const valid =
    entries.length <= NOTIFICATION_MAX_VARIABLES &&
    entries.every(
      ([key, value]) =>
        NOTIFICATION_VARIABLE_KEY_PATTERN.test(key) &&
        typeof value === 'string' &&
        value.length <= NOTIFICATION_MAX_VARIABLE_LENGTH &&
        !CONTROL_CHARS.test(value),
    );
  if (!valid) {
    throw new InvalidNotificationError(NOTIFICATION_REASONS.INVALID_VARIABLES);
  }
  return Object.fromEntries(entries.map(([key, value]) => [key, value.trim()]));
}

/** Proto3 sends '' for an absent optional string. */
function text(value: string | undefined | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function truncate(title: string): string {
  return title.length <= NOTIFICATION_TITLE_MAX_LENGTH
    ? title
    : `${title.slice(0, NOTIFICATION_TITLE_MAX_LENGTH - 1)}…`;
}
