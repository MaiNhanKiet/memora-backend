import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import {
  RESET_TEMPLATE_VARIABLE,
  VERIFICATION_TEMPLATE_VARIABLE,
  emailDeliveryUnavailable,
  type EmailSender,
  type OutboundEmail,
} from './email-sender';

type ResendSendResult = {
  error: { name: string } | null;
};

const VERIFICATION_TITLE = 'Xác thực tài khoản';
const VERIFICATION_BODY = 'Dùng mã dưới đây để xác thực email của bạn.';
const RESET_SUBJECT = 'MEMORA - Yêu cầu đặt lại mật khẩu';

export type ResendEmailClient = {
  send: (payload: {
    from: string;
    to: string[];
    subject: string;
    template: {
      id: string;
      variables: Record<string, string>;
    };
  }) => Promise<ResendSendResult>;
};

@Injectable()
export class ResendEmailSender implements EmailSender {
  private readonly logger = new Logger(ResendEmailSender.name);
  private readonly from: string;
  private readonly verifyTemplateId: string;
  private readonly resetTemplateId: string;
  private readonly notificationTemplateId: string;
  private readonly webBaseUrl: string;
  private readonly client: ResendEmailClient;

  constructor(
    configService: ConfigService,
    @Optional() client?: ResendEmailClient,
  ) {
    this.from = configService.getOrThrow<string>('iam.emailFrom');
    this.verifyTemplateId = configService.getOrThrow<string>(
      'iam.resendTemplateVerify',
    );
    this.resetTemplateId = configService.getOrThrow<string>(
      'iam.resendTemplateReset',
    );
    this.notificationTemplateId = configService.getOrThrow<string>(
      'iam.resendTemplateNotification',
    );
    this.webBaseUrl = configService
      .getOrThrow<string>('iam.emailActionBaseUrl')
      .replace(/\/+$/, '');
    this.client =
      client ??
      createResendClient(configService.getOrThrow<string>('iam.resendApiKey'));
  }

  async send(message: OutboundEmail): Promise<void> {
    const payload = this.toPayload(message);
    let result: ResendSendResult;
    try {
      result = await this.client.send(payload);
    } catch {
      this.logger.error('Resend request failed');
      throw emailDeliveryUnavailable();
    }

    if (result.error !== null) {
      this.logger.error(`Resend rejected the email: ${result.error.name}`);
      throw emailDeliveryUnavailable();
    }
  }

  private toPayload(
    message: OutboundEmail,
  ): Parameters<ResendEmailClient['send']>[0] {
    if (message.template === 'security-notice') {
      return {
        from: this.from,
        to: [message.to],
        subject: `MEMORA - ${message.title}`,
        template: {
          id: this.notificationTemplateId,
          variables: {
            TITLE: message.title,
            BODY: message.body,
            LINK_URL: `${this.webBaseUrl}${message.actionPath}`,
            MAIN_LABEL: message.facts[0].label,
            MAIN_VALUE: message.facts[0].value,
            SIDE_LABEL: message.facts[1].label,
            SIDE_VALUE: message.facts[1].value,
          },
        },
      };
    }

    if (message.template === 'email-verification') {
      const title = message.title ?? VERIFICATION_TITLE;
      return {
        from: this.from,
        to: [message.to],
        subject: `MEMORA - ${title}`,
        template: {
          id: this.verifyTemplateId,
          variables: {
            [VERIFICATION_TEMPLATE_VARIABLE]: message.code,
            TITLE: title,
            BODY: message.body ?? VERIFICATION_BODY,
          },
        },
      };
    }

    return {
      from: this.from,
      to: [message.to],
      subject: RESET_SUBJECT,
      template: {
        id: this.resetTemplateId,
        variables: {
          [RESET_TEMPLATE_VARIABLE]: message.actionUrl,
        },
      },
    };
  }
}

function createResendClient(apiKey: string): ResendEmailClient {
  const resend = new Resend(apiKey);
  return { send: (payload) => resend.emails.send(payload) };
}
