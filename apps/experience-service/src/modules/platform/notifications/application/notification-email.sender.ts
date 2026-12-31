import type { NotificationFacts } from '../domain/notification-catalog';

export const NOTIFICATION_EMAIL_SENDER = Symbol('NOTIFICATION_EMAIL_SENDER');

export interface EmailAttachment {
  readonly fileName: string;
  readonly mimeType: string;
  readonly content: Buffer;
}

export interface OutboundNotificationEmail {
  readonly to: string;
  readonly title: string;
  readonly body: string;
  /** Without them the template shows its default values. */
  readonly facts?: NotificationFacts;
  readonly actionPath?: string;
  readonly attachment?: EmailAttachment;
  /** The notification id: the provider ignores a second send with the same key. */
  readonly idempotencyKey: string;
}

/**
 * - `REJECTED`: this email was refused; the next one may work.
 * - `UNREACHABLE`: no answer from the provider; the next one would fail too.
 * - `BUSY`: not this email's fault (rate limit, quota, IAM down); it does not count as a try.
 */
export type EmailFailureKind = 'REJECTED' | 'UNREACHABLE' | 'BUSY';

/** `code` is a short code without any recipient data. */
export class EmailSendError extends Error {
  constructor(
    readonly kind: EmailFailureKind,
    readonly code: string,
  ) {
    super(code);
    this.name = 'EmailSendError';
  }
}

export function toEmailSendError(error: unknown): EmailSendError {
  return error instanceof EmailSendError
    ? error
    : new EmailSendError(
        'REJECTED',
        error instanceof Error ? error.name : 'UNKNOWN',
      );
}

export interface NotificationEmailSender {
  /** False: pending rows wait, nothing is sent. */
  readonly configured: boolean;
  send(email: OutboundNotificationEmail): Promise<void>;
}
