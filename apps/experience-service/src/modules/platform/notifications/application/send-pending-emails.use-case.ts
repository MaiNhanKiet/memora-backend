import { Inject, Injectable, Logger } from '@nestjs/common';
import { EmailAttachments } from './email-attachments';
import {
  NOTIFICATION_EMAIL_QUEUE,
  type NotificationEmailQueue,
  type PendingEmailResult,
} from './notification-email.queue';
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
import type { StoredNotification } from './notification.repository';

const MINUTE_MS = 60_000;
/** Wait before the 2nd, 3rd... try. After the last one the email is FAILED. */
export const EMAIL_RETRY_MINUTES = [1, 5, 15, 60, 240] as const;
/** Older than this, an email is not worth sending any more. */
export const EMAIL_MAX_AGE_MS = 24 * 60 * MINUTE_MS;
/** Bounds one run; the next one continues. */
const MAX_EMAILS_PER_RUN = 500;

interface FailedTries {
  readonly count: number;
  readonly nextTryAt: number;
  readonly forgetAt: number;
}

/** Sends the emails of PENDING notices, one at a time, oldest first. */
@Injectable()
export class SendPendingEmailsUseCase {
  private readonly logger = new Logger(SendPendingEmailsUseCase.name);
  /**
   * V3 has no column for tries, so they are counted here. A restart starts the count again, which
   * the age limit bounds.
   */
  private readonly failedTries = new Map<string, FailedTries>();

  constructor(
    @Inject(NOTIFICATION_EMAIL_QUEUE)
    private readonly queue: NotificationEmailQueue,
    @Inject(NOTIFICATION_EMAIL_SENDER)
    private readonly sender: NotificationEmailSender,
    @Inject(NOTIFICATION_RECIPIENTS)
    private readonly recipients: NotificationRecipients,
    private readonly attachments: EmailAttachments,
  ) {}

  async run(clock: () => number = Date.now): Promise<void> {
    const oldest = new Date(clock() - EMAIL_MAX_AGE_MS);
    const expired = await this.queue.failOlderThan(oldest);
    if (expired > 0) {
      this.logger.error(`${expired} notification emails expired unsent`);
    }
    this.forgetOldTries(clock());
    if (!this.sender.configured || !this.recipients.configured) return;

    let stop = false;
    for (let sent = 0; sent < MAX_EMAILS_PER_RUN && !stop; sent += 1) {
      const found = await this.queue.processNext(
        { createdAfter: oldest, skipIds: this.waitingIds(clock()) },
        async (notice) => {
          try {
            const result = await this.deliver(notice);
            this.failedTries.delete(notice.id);
            return result;
          } catch (error: unknown) {
            const failure = toEmailSendError(error);
            stop = failure.kind !== 'REJECTED';
            return failure.kind === 'BUSY'
              ? this.busy(failure)
              : this.failedOnce(notice, failure, clock());
          }
        },
      );
      if (!found) return;
    }
  }

  private async deliver(
    notice: StoredNotification,
  ): Promise<PendingEmailResult> {
    const to = await this.addressOf(notice.userId);
    if (to === undefined) return 'NONE';
    const attachment =
      notice.attachmentAssetId &&
      (await this.attachments.read(notice.attachmentAssetId));
    await this.sender.send({
      to,
      title: notice.title,
      body: notice.body,
      facts: notice.facts,
      actionPath: notice.actionPath,
      ...(attachment && { attachment }),
      idempotencyKey: notice.id,
    });
    return 'SENT';
  }

  private addressOf(userId: string): Promise<string | undefined> {
    return this.recipients.emailOf(userId).catch(() => {
      throw new EmailSendError('BUSY', 'IAM_UNAVAILABLE');
    });
  }

  private busy(failure: EmailSendError): PendingEmailResult {
    this.logger.warn(`Notification emails paused (${failure.code})`);
    return 'KEEP';
  }

  private failedOnce(
    notice: StoredNotification,
    failure: EmailSendError,
    now: number,
  ): PendingEmailResult {
    const count = (this.failedTries.get(notice.id)?.count ?? 0) + 1;
    const waitMinutes = EMAIL_RETRY_MINUTES.at(count - 1);
    if (waitMinutes === undefined) {
      this.failedTries.delete(notice.id);
      this.logger.error(
        `Notification email ${notice.id} given up after ${count} tries (${failure.code})`,
      );
      return 'FAILED';
    }
    this.failedTries.set(notice.id, {
      count,
      nextTryAt: now + waitMinutes * MINUTE_MS,
      forgetAt: notice.createdAt.getTime() + EMAIL_MAX_AGE_MS,
    });
    this.logger.warn(
      `Notification email ${notice.id} failed, try ${count} (${failure.code}); again in ${waitMinutes} min`,
    );
    return 'KEEP';
  }

  private waitingIds(now: number): string[] {
    return [...this.failedTries]
      .filter(([, tries]) => tries.nextTryAt > now)
      .map(([id]) => id);
  }

  private forgetOldTries(now: number): void {
    for (const [id, tries] of this.failedTries) {
      if (tries.forgetAt <= now) this.failedTries.delete(id);
    }
  }
}
