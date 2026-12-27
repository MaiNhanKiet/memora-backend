import type { User } from '../generated/prisma/client';

export const USER_ID = '11111111-1111-4111-8111-111111111111';
export const GUEST_ID = '22222222-2222-4222-8222-222222222222';
export const ROLE_ID = '33333333-3333-4333-8333-333333333333';
export const PHONE = '+84912345678';

const CREATED_AT = new Date('2026-12-27T01:00:00.000Z');

export function accountUser(patch: Partial<User> = {}): User {
  return {
    id: USER_ID,
    fullName: 'Ada',
    accountType: 'REGISTERED',
    email: 'ada@example.test',
    phone: null,
    passwordHash: 'stored-hash',
    googleSub: null,
    emailVerifiedAt: CREATED_AT,
    phoneVerifiedAt: null,
    status: 'ACTIVE',
    termsVersion: null,
    termsAcceptedAt: null,
    lastLoginAt: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...patch,
  };
}

export function guestUser(patch: Partial<User> = {}): User {
  return accountUser({
    id: GUEST_ID,
    fullName: 'Khách hàng',
    accountType: 'GUEST',
    email: null,
    emailVerifiedAt: null,
    passwordHash: null,
    phone: PHONE,
    phoneVerifiedAt: CREATED_AT,
    ...patch,
  });
}
