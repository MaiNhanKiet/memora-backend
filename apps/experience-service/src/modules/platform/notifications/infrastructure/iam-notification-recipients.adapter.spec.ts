import type { OutboundGrpcConnection } from '@app/common';
import { status } from '@grpc/grpc-js';
import { of, throwError } from 'rxjs';
import { IamNotificationRecipients } from './iam-notification-recipients.adapter';

describe('IamNotificationRecipients', () => {
  const iam = { getUserById: jest.fn(), listActiveUserIdsByRole: jest.fn() };
  const recipients = new IamNotificationRecipients({
    isConfigured: true,
    service: () => iam,
    metadata: () => ({}),
  } as unknown as OutboundGrpcConnection);
  const user = {
    status: 'ACTIVE',
    email: 'alice@example.test',
    emailVerifiedAt: '2026-12-01T00:00:00.000Z',
  };

  beforeEach(() => jest.resetAllMocks());

  it('gives the email of an active account with a verified address only', async () => {
    iam.getUserById.mockReturnValueOnce(of({ user }));
    await expect(recipients.verifiedEmail('u')).resolves.toBe(user.email);
    for (const change of [
      { status: 'LOCKED' },
      { status: 'GUEST' },
      { emailVerifiedAt: undefined },
      { email: '' },
    ]) {
      iam.getUserById.mockReturnValueOnce(of({ user: { ...user, ...change } }));
      await expect(recipients.verifiedEmail('u')).resolves.toBeUndefined();
    }
  });

  it('tells a missing account from an IAM that is down', async () => {
    iam.getUserById.mockReturnValueOnce(
      throwError(() => Object.assign(new Error(), { code: status.NOT_FOUND })),
    );
    await expect(recipients.verifiedEmail('u')).resolves.toBeUndefined();
    iam.getUserById.mockReturnValueOnce(
      throwError(() =>
        Object.assign(new Error(), { code: status.UNAVAILABLE }),
      ),
    );
    await expect(recipients.verifiedEmail('u')).rejects.toMatchObject({
      status: 503,
    });
  });

  it('reads an empty role as no recipients', async () => {
    iam.listActiveUserIdsByRole.mockReturnValueOnce(of({}));
    await expect(recipients.activeUserIdsByRole('MANAGER')).resolves.toEqual(
      [],
    );
  });
});
