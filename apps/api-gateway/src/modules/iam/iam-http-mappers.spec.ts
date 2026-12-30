import type { PublicUserMessage } from '@app/contracts';
import { toPublicUserResponse } from './auth/mappers/auth-http.mapper';
import { toGuestVerificationResponse } from './guest-identity/mappers/guest-identity-http.mapper';
import {
  maskPhone,
  toAdminUserResponse,
} from './user-management/mappers/user-management-http.mapper';

const AT = '2026-12-27T01:00:00.000Z';
const user: PublicUserMessage = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'ada@example.test',
  fullName: 'Ada',
  accountType: 'REGISTERED',
  phone: '+84912345678',
  hasPassword: true,
  googleLinked: false,
  status: 'ACTIVE',
  emailVerifiedAt: AT,
  createdAt: AT,
  updatedAt: AT,
};
const guest: PublicUserMessage = {
  id: '22222222-2222-4222-8222-222222222222',
  email: '',
  fullName: 'Khách hàng',
  accountType: 'GUEST',
  hasPassword: false,
  googleLinked: false,
  status: 'ACTIVE',
  createdAt: AT,
  updatedAt: AT,
};

describe('toPublicUserResponse', () => {
  it('has the shape of plan section 3.1', () => {
    expect(toPublicUserResponse(user)).toEqual({
      id: user.id,
      fullName: 'Ada',
      accountType: 'REGISTERED',
      status: 'ACTIVE',
      email: 'ada@example.test',
      emailVerified: true,
      emailVerifiedAt: AT,
      phone: '+84912345678',
      hasPassword: true,
      googleLinked: false,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it('leaves out empty fields', () => {
    const result = toPublicUserResponse(guest);

    expect(result.emailVerified).toBe(false);
    for (const key of ['email', 'emailVerifiedAt', 'phone']) {
      expect(result).not.toHaveProperty(key);
    }
  });
});

describe('toAdminUserResponse', () => {
  it('masks the phone and always has roleCodes', () => {
    const result = toAdminUserResponse(user);

    expect(result.phoneMasked).toBe('+84******678');
    expect(result.roleCodes).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('912345');
  });

  it('works for a guest without an email', () => {
    expect(toAdminUserResponse(guest)).toEqual({
      id: guest.id,
      fullName: 'Khách hàng',
      accountType: 'GUEST',
      status: 'ACTIVE',
      hasPassword: false,
      googleLinked: false,
      roleCodes: [],
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it('never shows a short number in full', () => {
    expect(maskPhone('+841234')).toBe('+84***234');
  });
});

describe('toGuestVerificationResponse', () => {
  it('GUEST_VERIFIED carries the access token', () => {
    expect(
      toGuestVerificationResponse({
        outcome: 'GUEST_VERIFIED',
        email: 'lan@example.test',
        userId: guest.id,
        guestAccessToken: 'ga_token',
        guestAccessExpiresInSeconds: 86400,
      }),
    ).toEqual({
      outcome: 'GUEST_VERIFIED',
      email: 'lan@example.test',
      userId: guest.id,
      guestAccessToken: 'ga_token',
      guestAccessExpiresInSeconds: 86400,
    });
  });

  it('ACCOUNT_EXISTS drops the user id and access token, whatever IAM sends', () => {
    expect(
      toGuestVerificationResponse({
        outcome: 'ACCOUNT_EXISTS',
        email: 'lan@example.test',
        userId: user.id,
        guestAccessToken: 'ga_token',
        guestAccessExpiresInSeconds: 1,
      }),
    ).toEqual({ outcome: 'ACCOUNT_EXISTS', email: 'lan@example.test' });
  });
});
