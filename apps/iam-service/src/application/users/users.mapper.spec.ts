import { accountUser, guestUser } from '../../../test/user.fixture';
import { toPublicUser, toPublicUserMessage } from './users.mapper';

describe('toPublicUserMessage', () => {
  it('shows how the user can sign in, never the hash or google_sub', () => {
    const message = toPublicUserMessage(
      toPublicUser(accountUser({ googleSub: 'google-subject' })),
    );

    expect(message).toMatchObject({
      email: 'ada@example.test',
      accountType: 'REGISTERED',
      hasPassword: true,
      googleLinked: true,
      emailVerifiedAt: '2026-12-27T01:00:00.000Z',
    });
    expect(JSON.stringify(message)).not.toMatch(/stored-hash|google-subject/);
  });

  it('sends an empty email when there is none and leaves out empty fields', () => {
    const message = toPublicUserMessage(
      toPublicUser(guestUser({ email: null, emailVerifiedAt: null })),
    );

    expect(message).toMatchObject({
      email: '',
      accountType: 'GUEST',
      hasPassword: false,
      googleLinked: false,
    });
    expect(message).not.toHaveProperty('phone');
    expect(message).not.toHaveProperty('emailVerifiedAt');
    expect(message).not.toHaveProperty('lastLoginAt');
  });
});
