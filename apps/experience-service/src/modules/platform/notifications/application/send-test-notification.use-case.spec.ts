import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { InboxSignals } from './inbox-signals';
import { EmailSendError } from './notification-email.sender';
import {
  NotificationRecipientNotFoundError,
  type NotificationRepository,
} from './notification.repository';
import type { NotificationDraft } from '../domain/notification-request';
import { SendTestNotificationUseCase } from './send-test-notification.use-case';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const CREATED = new Date('2026-12-27T08:00:00.000Z');
const REFUND = { actor: { userId: ADMIN }, notificationType: 'REFUND_PAID' };

function setup(configured = true) {
  const repository = {
    create: jest.fn((draft: NotificationDraft, userIds: string[]) =>
      Promise.resolve({
        ids: ['n-1'],
        created: [
          { ...draft, id: 'n-1', userId: userIds[0], createdAt: CREATED },
        ],
      }),
    ),
  };
  const recipients = {
    configured: true,
    activeUserIdsByRole: jest.fn(),
    verifiedEmail: jest.fn().mockResolvedValue('admin@example.test'),
  };
  const sender = { configured, send: jest.fn().mockResolvedValue(undefined) };
  const signals = { created: jest.fn() };
  const useCase = new SendTestNotificationUseCase(
    repository as unknown as NotificationRepository,
    recipients,
    sender,
    signals as unknown as InboxSignals,
  );
  return { repository, recipients, sender, signals, useCase };
}

describe('SendTestNotificationUseCase', () => {
  it('sends the caller the notice and its email, and stores the email as sent', async () => {
    const { repository, recipients, sender, signals, useCase } = setup();
    const result = await useCase.execute(REFUND);
    expect(result).toMatchObject({
      notification: { notificationId: 'n-1', notificationType: 'REFUND_PAID' },
      emailStatus: 'SENT',
    });
    expect(result.emailReason).toBeUndefined();
    expect(recipients.verifiedEmail).toHaveBeenCalledWith(ADMIN);
    const [draft, userIds] = repository.create.mock.calls[0];
    expect(userIds).toEqual([ADMIN]);
    // Not PENDING: the email job would send it again.
    expect(draft.emailStatus).toBe('SENT');
    expect(sender.send).toHaveBeenCalledWith({
      to: 'admin@example.test',
      title: draft.title,
      body: draft.body,
      facts: draft.facts,
      actionPath: '/',
      idempotencyKey: draft.eventKey,
    });
    expect(signals.created).toHaveBeenCalledTimes(1);

    await useCase.execute(REFUND);
    expect(repository.create.mock.calls[1][0].eventKey).not.toBe(
      draft.eventKey,
    );
  });

  it('sends no email for a type that is only for the app', async () => {
    const { repository, sender, useCase } = setup();
    await expect(
      useCase.execute({ ...REFUND, notificationType: 'WORK_ORDER_ASSIGNED' }),
    ).resolves.toMatchObject({
      emailStatus: 'NONE',
      emailReason: 'APP_ONLY_TYPE',
    });
    expect(sender.send).not.toHaveBeenCalled();
    expect(repository.create).toHaveBeenCalledTimes(1);
  });

  it('says why there is no email', async () => {
    await expect(setup(false).useCase.execute(REFUND)).resolves.toMatchObject({
      emailStatus: 'NONE',
      emailReason: 'EMAIL_NOT_CONFIGURED',
    });

    const { recipients, sender, repository, useCase } = setup();
    recipients.verifiedEmail.mockResolvedValueOnce(undefined);
    await expect(useCase.execute(REFUND)).resolves.toMatchObject({
      emailStatus: 'NONE',
      emailReason: 'NO_VERIFIED_EMAIL',
    });
    recipients.verifiedEmail.mockRejectedValueOnce(new Error('down'));
    await expect(useCase.execute(REFUND)).resolves.toMatchObject({
      emailStatus: 'FAILED',
      emailReason: 'IAM_UNAVAILABLE',
    });
    sender.send.mockRejectedValueOnce(
      new EmailSendError('REJECTED', 'RESEND_not_found'),
    );
    await expect(useCase.execute(REFUND)).resolves.toMatchObject({
      emailStatus: 'FAILED',
      emailReason: 'RESEND_not_found',
    });
    expect(repository.create.mock.lastCall?.[0].emailStatus).toBe('FAILED');
  });

  it('refuses an unknown type before it does anything', async () => {
    const { repository, sender, useCase } = setup();
    await expect(
      useCase.execute({ ...REFUND, notificationType: 'NOPE' }),
    ).rejects.toThrow(BadRequestException);
    expect(sender.send).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('answers 404 when the caller is not a user row', async () => {
    const { repository, useCase } = setup();
    repository.create.mockRejectedValueOnce(
      new NotificationRecipientNotFoundError(),
    );
    await expect(useCase.execute(REFUND)).rejects.toThrow(NotFoundException);
  });
});
