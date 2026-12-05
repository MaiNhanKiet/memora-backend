export interface OutboundNotificationEmail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  /** The notification id: the provider de-duplicates a retried send. */
  readonly idempotencyKey: string;
}

/** Thrown by an adapter when the provider did not accept the email. Message is a short code. */
export class EmailSendError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'EmailSendError';
  }
}

export interface NotificationEmailSenderPort {
  /** False when the Resend key or sender address is missing. */
  readonly configured: boolean;
  send(email: OutboundNotificationEmail): Promise<void>;
}

export const NOTIFICATION_EMAIL_SENDER_PORT = Symbol(
  'NOTIFICATION_EMAIL_SENDER_PORT',
);
