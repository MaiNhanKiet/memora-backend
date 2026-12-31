import { Resend } from 'resend';
import {
  EmailSendError,
  type NotificationEmailSender,
  type OutboundNotificationEmail,
} from '../application/notification-email.sender';

const SEND_TIMEOUT_MS = 10_000;

/** Resend refuses every email for now, whatever is in it. */
const BUSY_ERRORS: ReadonlySet<string> = new Set([
  'rate_limit_exceeded',
  'daily_quota_exceeded',
  'monthly_quota_exceeded',
]);

export interface ResendNotificationPayload {
  readonly from: string;
  readonly to: string[];
  readonly subject: string;
  readonly attachments?: {
    readonly filename: string;
    readonly contentType: string;
    /** Base64. */
    readonly content: string;
  }[];
  readonly template: {
    readonly id: string;
    readonly variables: {
      readonly TITLE: string;
      readonly BODY: string;
      readonly LINK_URL: string;
      readonly MAIN_LABEL?: string;
      readonly MAIN_VALUE?: string;
      readonly SIDE_LABEL?: string;
      readonly SIDE_VALUE?: string;
    };
  };
}

export interface ResendNotificationClient {
  send(
    payload: ResendNotificationPayload,
    options: { idempotencyKey: string },
  ): Promise<{ error: { name: string } | null }>;
}

export interface ResendNotificationConfig {
  readonly apiKey: string;
  readonly from: string;
  readonly templateId: string;
  /** Without a trailing slash. */
  readonly webBaseUrl: string;
}

/** One Resend template for every notice: TITLE, BODY, LINK_URL and two facts with default values. */
export class ResendNotificationEmailSender implements NotificationEmailSender {
  readonly configured = true;
  private readonly client: ResendNotificationClient;

  constructor(
    private readonly config: ResendNotificationConfig,
    client?: ResendNotificationClient,
  ) {
    this.client = client ?? createResendClient(config.apiKey);
  }

  async send(email: OutboundNotificationEmail): Promise<void> {
    const { error } = await this.request(email);
    if (error === null) return;
    throw new EmailSendError(
      BUSY_ERRORS.has(error.name) ? 'BUSY' : 'REJECTED',
      `RESEND_${error.name}`,
    );
  }

  private async request(
    email: OutboundNotificationEmail,
  ): Promise<{ error: { name: string } | null }> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        this.client.send(this.toPayload(email), {
          idempotencyKey: email.idempotencyKey,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Resend timeout')),
            SEND_TIMEOUT_MS,
          );
        }),
      ]);
    } catch {
      throw new EmailSendError('UNREACHABLE', 'RESEND_REQUEST_FAILED');
    } finally {
      clearTimeout(timer);
    }
  }

  private toPayload(
    email: OutboundNotificationEmail,
  ): ResendNotificationPayload {
    return {
      from: this.config.from,
      to: [email.to],
      subject: `MEMORA - ${email.title}`,
      ...(email.attachment && {
        attachments: [
          {
            filename: email.attachment.fileName,
            contentType: email.attachment.mimeType,
            content: email.attachment.content.toString('base64'),
          },
        ],
      }),
      template: {
        id: this.config.templateId,
        variables: {
          TITLE: plainText(email.title),
          BODY: plainText(email.body),
          LINK_URL: `${this.config.webBaseUrl}${email.actionPath ?? '/'}`,
          ...(email.facts && {
            MAIN_LABEL: plainText(email.facts[0].label),
            MAIN_VALUE: plainText(email.facts[0].value),
            SIDE_LABEL: plainText(email.facts[1].label),
            SIDE_VALUE: plainText(email.facts[1].value),
          }),
        },
      },
    };
  }
}

/** API key, sender, web origin or IAM is missing: rows wait and then expire. */
export class UnconfiguredNotificationEmailSender implements NotificationEmailSender {
  readonly configured = false;

  send(): Promise<void> {
    return Promise.reject(new EmailSendError('BUSY', 'EMAIL_NOT_CONFIGURED'));
  }
}

/** The template puts the values into HTML and Resend does not say that it escapes them. */
function plainText(value: string): string {
  return value.replaceAll('<', '‹').replaceAll('>', '›');
}

function createResendClient(apiKey: string): ResendNotificationClient {
  const resend = new Resend(apiKey);
  return {
    send: (payload, options) => resend.emails.send(payload, options),
  };
}
