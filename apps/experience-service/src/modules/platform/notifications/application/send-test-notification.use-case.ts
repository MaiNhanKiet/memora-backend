import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  TEST_EMAIL_REASONS,
  type SendTestNotificationRequest,
  type SendTestNotificationResponse,
} from '@app/contracts';
import { NOTIFICATION_CATALOG } from '../domain/notification-catalog';
import {
  isNotificationType,
  NOTIFICATION_REASONS,
  type NotificationDraft,
} from '../domain/notification-request';
import { sampleDraft } from '../domain/notification-samples';
import { InboxSignals } from './inbox-signals';
import { toInboxItem } from './inbox.use-cases';
import {
  EmailSendError,
  NOTIFICATION_EMAIL_SENDER,
  toEmailSendError,
  type NotificationEmailSender,
} from './notification-email.sender';
import {
  NOTIFICATION_RECIPIENTS,
  type NotificationRecipients,
} from './notification-recipients.port';
import {
  NOTIFICATION_REPOSITORY,
  NotificationRecipientNotFoundError,
  type NotificationRepository,
} from './notification.repository';

type EmailResult = Pick<
  SendTestNotificationResponse,
  'emailStatus' | 'emailReason'
>;

/**
 * Sends the caller one sample notice, to check the texts and the Resend setup. The email does not
 * go through the email job, which would retry for hours and tell nobody why it failed.
 */
@Injectable()
export class SendTestNotificationUseCase {
  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly notifications: NotificationRepository,
    @Inject(NOTIFICATION_RECIPIENTS)
    private readonly recipients: NotificationRecipients,
    @Inject(NOTIFICATION_EMAIL_SENDER)
    private readonly sender: NotificationEmailSender,
    private readonly signals: InboxSignals,
  ) {}

  async execute(
    request: SendTestNotificationRequest,
  ): Promise<SendTestNotificationResponse> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const type = request.notificationType;
    if (!isNotificationType(type)) {
      throw new BadRequestException(NOTIFICATION_REASONS.INVALID_TYPE);
    }
    const draft = sampleDraft(type, `test:${randomUUID()}`);
    const email: EmailResult = NOTIFICATION_CATALOG[type].email
      ? await this.sendEmail(userId, draft)
      : { emailStatus: 'NONE', emailReason: TEST_EMAIL_REASONS.APP_ONLY_TYPE };

    const { created } = await this.notifications
      .create(
        { ...draft, emailStatus: email.emailStatus },
        [userId],
        new Date(),
      )
      .catch((error: unknown) => {
        throw error instanceof NotificationRecipientNotFoundError
          ? new NotFoundException(NOTIFICATION_REASONS.RECIPIENT_NOT_FOUND)
          : error;
      });
    const [notice] = created;
    this.signals.created(notice);
    return { notification: toInboxItem(notice), ...email };
  }

  private async sendEmail(
    userId: string,
    draft: NotificationDraft,
  ): Promise<EmailResult> {
    if (!this.sender.configured || !this.recipients.configured) {
      return {
        emailStatus: 'NONE',
        emailReason: TEST_EMAIL_REASONS.NOT_CONFIGURED,
      };
    }
    try {
      const to = await this.recipients.verifiedEmail(userId).catch(() => {
        throw new EmailSendError('BUSY', 'IAM_UNAVAILABLE');
      });
      if (to === undefined) {
        return {
          emailStatus: 'NONE',
          emailReason: TEST_EMAIL_REASONS.NO_VERIFIED_EMAIL,
        };
      }
      await this.sender.send({
        to,
        title: draft.title,
        body: draft.body,
        actionPath: draft.actionPath,
        idempotencyKey: draft.eventKey,
      });
      return { emailStatus: 'SENT' };
    } catch (error: unknown) {
      return {
        emailStatus: 'FAILED',
        emailReason: toEmailSendError(error).code,
      };
    }
  }
}
