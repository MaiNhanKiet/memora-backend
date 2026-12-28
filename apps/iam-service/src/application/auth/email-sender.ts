import { ServiceUnavailableException } from '@nestjs/common';

export const EMAIL_SENDER = Symbol('EMAIL_SENDER');

export const VERIFICATION_TEMPLATE_VARIABLE = 'OTP';
export const RESET_TEMPLATE_VARIABLE = 'RESET_LINK';

export interface EmailFact {
  readonly label: string;
  readonly value: string;
}

export type OutboundEmail =
  | {
      to: string;
      template: 'email-verification';
      code: string;
      /** What the code is for. Absent: the registration text. */
      title?: string;
      body?: string;
    }
  | {
      to: string;
      template: 'password-reset';
      actionUrl: string;
    }
  | {
      to: string;
      template: 'security-notice';
      title: string;
      body: string;
      /** Path of the web page that the button opens. */
      actionPath: string;
      /** The two figures that the template shows large. */
      facts: readonly [EmailFact, EmailFact];
    };

export interface EmailSender {
  send(message: OutboundEmail): Promise<void>;
}

export function emailDeliveryUnavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException('Email delivery is unavailable');
}
