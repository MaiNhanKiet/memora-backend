import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { EnqueueNotificationRequest } from '@app/contracts';
import type { InboxSignals } from './inbox-signals';
import {
  NotificationEventKeyConflictError,
  NotificationRecipientNotFoundError,
  type NotificationRepository,
  type StoredNotification,
} from './notification.repository';
import { SendNotificationUseCase } from './send-notification.use-case';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const REVIEW: EnqueueNotificationRequest = {
  eventKey: 'PICKUP_REVIEW_30:1',
  notificationType: 'UNCLAIMED_MANAGER_REVIEW',
  roleCode: 'MANAGER',
  variables: {
    orderCode: 'MEM-1',
    ringLabel: 'nhẫn',
    actionPath: '/admin/orders/1',
  },
};

function stored(change: Partial<StoredNotification> = {}): StoredNotification {
  return {
    id: 'n-1',
    userId: ALICE,
    notificationType: 'UNCLAIMED_MANAGER_REVIEW',
    title: 'Tiêu đề',
    body: 'Nội dung',
    emailStatus: 'PENDING',
    createdAt: new Date('2026-12-27T08:00:00.000Z'),
    ...change,
  };
}

describe('SendNotificationUseCase', () => {
  const repository = { create: jest.fn(), find: jest.fn() };
  const recipients = {
    configured: true,
    activeUserIdsByRole: jest.fn(),
    verifiedEmail: jest.fn(),
  };
  const signals = { created: jest.fn() };
  const emails = { wake: jest.fn() };
  const useCase = new SendNotificationUseCase(
    repository as unknown as NotificationRepository,
    recipients,
    signals as unknown as InboxSignals,
    emails,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
  });

  it('makes one notice per active Manager, tells their pages and starts the emails', async () => {
    recipients.activeUserIdsByRole.mockResolvedValue([ALICE, BOB]);
    repository.create.mockResolvedValue({
      ids: ['n-1', 'n-2'],
      created: [stored(), stored({ id: 'n-2', userId: BOB })],
    });
    await expect(useCase.execute(REVIEW)).resolves.toEqual({
      notificationIds: ['n-1', 'n-2'],
      createdCount: 2,
    });
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: REVIEW.eventKey,
        emailStatus: 'PENDING',
        actionPath: '/admin/orders/1',
      }),
      [ALICE, BOB],
      expect.any(Date),
    );
    expect(
      signals.created.mock.calls.map(
        ([notice]) => (notice as StoredNotification).userId,
      ),
    ).toEqual([ALICE, BOB]);
    expect(emails.wake).toHaveBeenCalledTimes(1);
  });

  it('does nothing twice for the same event', async () => {
    recipients.activeUserIdsByRole.mockResolvedValue([ALICE]);
    repository.create.mockResolvedValue({ ids: ['n-1'], created: [] });
    await expect(useCase.execute(REVIEW)).resolves.toEqual({
      notificationIds: ['n-1'],
      createdCount: 0,
    });
    expect(signals.created).not.toHaveBeenCalled();
    expect(emails.wake).not.toHaveBeenCalled();
  });

  it('starts no email for a notice that is only for the app', async () => {
    repository.create.mockResolvedValue({ ids: ['n-1'], created: [stored()] });
    await useCase.execute({
      eventKey: 'DESIGN_APPROVED:1',
      notificationType: 'DESIGN_APPROVED',
      userId: ALICE,
      variables: { orderCode: 'MEM-1', actionPath: '/orders/1' },
    });
    expect(recipients.activeUserIdsByRole).not.toHaveBeenCalled();
    expect(emails.wake).not.toHaveBeenCalled();
  });

  it('answers with no ids when nobody active has the role', async () => {
    recipients.activeUserIdsByRole.mockResolvedValue([]);
    await expect(useCase.execute(REVIEW)).resolves.toEqual({
      notificationIds: [],
      createdCount: 0,
    });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('fails when IAM does not answer, so the caller sends the event again', async () => {
    recipients.activeUserIdsByRole.mockRejectedValue(
      new ServiceUnavailableException(),
    );
    await expect(useCase.execute(REVIEW)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it.each([
    [new NotificationEventKeyConflictError(), ConflictException],
    [new NotificationRecipientNotFoundError(), NotFoundException],
  ])('maps %p', async (error, expected) => {
    recipients.activeUserIdsByRole.mockResolvedValue([ALICE]);
    repository.create.mockRejectedValue(error);
    await expect(useCase.execute(REVIEW)).rejects.toThrow(expected);
  });

  it('refuses a request that breaks the rules', async () => {
    await expect(
      useCase.execute({ ...REVIEW, eventKey: 'a b' }),
    ).rejects.toThrow(BadRequestException);
  });

  it.each([
    ['SENT', true],
    ['NONE', true],
    ['PENDING', false],
    ['FAILED', false],
  ] as const)('status %s: reached the person %s', async (status, reached) => {
    repository.find.mockResolvedValue(stored({ emailStatus: status }));
    const result = await useCase.deliveryStatus({ notificationId: ALICE });
    expect(result.status).toBe(status);
    expect(result.sentAt !== undefined).toBe(reached);
  });

  it('has no status for an unknown id', async () => {
    repository.find.mockResolvedValue(undefined);
    for (const notificationId of ['x', ALICE]) {
      await expect(useCase.deliveryStatus({ notificationId })).rejects.toThrow(
        NotFoundException,
      );
    }
  });
});
