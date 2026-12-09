import { isRelativeActionPath } from './notification-templates';

/**
 * Manager alerts stay on the configured Manager email and never reach the inbox of a MANAGER
 * user (decision N3): every `*_MANAGER_REVIEW` / `*_MANAGER_SUMMARY` type and CLAIM_SLA_OVERDUE.
 */
const MANAGER_ALERT_TYPE = /_MANAGER_(REVIEW|SUMMARY)$/;
const EMAIL_ONLY_TYPES: ReadonlySet<string> = new Set(['CLAIM_SLA_OVERDUE']);

export function isManagerAlertType(notificationType: string): boolean {
  return (
    MANAGER_ALERT_TYPE.test(notificationType) ||
    EMAIL_ONLY_TYPES.has(notificationType)
  );
}

export interface InboxRecipient {
  readonly notificationType: string;
  readonly recipientUserId: string | undefined;
  readonly recipientCustomerIdentityId: string | undefined;
}

/**
 * Inbox only for a recipient with an account (decision N1): a user id or a customer identity id.
 * A recipient known by email only (guest, configured Manager address) gets the email alone.
 */
export function isInboxVisible(recipient: InboxRecipient): boolean {
  if (isManagerAlertType(recipient.notificationType)) {
    return false;
  }
  return (
    recipient.recipientUserId !== undefined ||
    recipient.recipientCustomerIdentityId !== undefined
  );
}

export interface NotificationNavigationData {
  readonly notificationId: string;
  readonly type: string;
  readonly referenceType?: string;
  readonly referenceId?: string;
  /** Relative in-app path (template actionPath); never an absolute or signed URL. */
  readonly actionPath?: string;
}

/** Minimal navigation data stored in data_json. No template text and no signed links. */
export function buildNavigationData(input: {
  readonly notificationId: string;
  readonly notificationType: string;
  readonly referenceType: string | undefined;
  readonly referenceId: string | undefined;
  readonly actionPath: string | undefined;
}): NotificationNavigationData {
  return {
    notificationId: input.notificationId,
    type: input.notificationType,
    ...(input.referenceType !== undefined && {
      referenceType: input.referenceType,
    }),
    ...(input.referenceId !== undefined && { referenceId: input.referenceId }),
    ...(input.actionPath !== undefined &&
      isRelativeActionPath(input.actionPath) && {
        actionPath: input.actionPath,
      }),
  };
}
