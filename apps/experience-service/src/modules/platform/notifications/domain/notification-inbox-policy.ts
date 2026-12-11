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

/**
 * Phase 5 event types (decision N4): inbox (+ push later) only, never an EMAIL delivery, unless
 * the user decides otherwise later. A request of these types needs an account recipient.
 */
const INBOX_ONLY_TYPES: ReadonlySet<string> = new Set([
  'PAYMENT_SUCCEEDED',
  'ORDER_PAYMENT_EXPIRED',
  'ORDER_CANCELLED',
  'ORDER_CANCELLATION_APPROVED',
  'ORDER_CANCELLATION_REJECTED',
  'REFUND_PAID',
  'DESIGN_APPROVED',
  'DESIGN_CHANGES_REQUESTED',
  'FINAL_QUOTE_READY',
  'ORDER_IN_PRODUCTION',
  'WORK_ORDER_ASSIGNED',
  'QC_REWORK_REQUIRED',
  'PRODUCTION_INCIDENT_RESOLVED',
]);

/** False for inbox-only types: EnqueueNotification creates no EMAIL delivery for them. */
export function isEmailDelivered(notificationType: string): boolean {
  return !INBOX_ONLY_TYPES.has(notificationType);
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
