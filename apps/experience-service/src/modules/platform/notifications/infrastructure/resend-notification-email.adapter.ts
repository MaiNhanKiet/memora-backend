import { Resend } from 'resend';
import {
  EmailSendError,
  type NotificationEmailSenderPort,
  type OutboundNotificationEmail,
} from '../application/email-sender.port';

export interface ResendNotificationClient {
  send: (
    payload: { from: string; to: string[]; subject: string; text: string },
    options: { idempotencyKey: string },
  ) => Promise<{ error: { name: string } | null }>;
}

/** Plain-text email through Resend. The notification id is the idempotency key. */
export class ResendNotificationEmailAdapter implements NotificationEmailSenderPort {
  readonly configured = true;
  private readonly client: ResendNotificationClient;

  constructor(
    private readonly from: string,
    apiKey: string,
    client?: ResendNotificationClient,
  ) {
    this.client = client ?? createResendClient(apiKey);
  }

  async send(email: OutboundNotificationEmail): Promise<void> {
    let result: { error: { name: string } | null };
    try {
      result = await this.client.send(
        {
          from: this.from,
          to: [email.to],
          subject: email.subject,
          text: email.text,
        },
        { idempotencyKey: email.idempotencyKey },
      );
    } catch {
      throw new EmailSendError('RESEND_REQUEST_FAILED');
    }
    if (result.error !== null) {
      throw new EmailSendError(`RESEND_${result.error.name}`);
    }
  }
}

/** Used when EXPERIENCE_RESEND_API_KEY or EXPERIENCE_EMAIL_FROM is missing. */
export class UnconfiguredNotificationEmailAdapter implements NotificationEmailSenderPort {
  readonly configured = false;

  send(): Promise<void> {
    return Promise.reject(new EmailSendError('EMAIL_NOT_CONFIGURED'));
  }
}

function createResendClient(apiKey: string): ResendNotificationClient {
  const resend = new Resend(apiKey);
  return {
    send: (payload, options) => resend.emails.send(payload, options),
  };
}
