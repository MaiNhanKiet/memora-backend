import type { UserStatus } from '@app/contracts';
import type { User } from '../../../generated/prisma/client';

export const USER_STATUS = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  LOCKED: 'LOCKED',
} as const satisfies Record<UserStatus, UserStatus>;

export const ACCOUNT_TYPE = {
  GUEST: 'GUEST',
  REGISTERED: 'REGISTERED',
} as const;

export function isActiveUserStatus(status: string): boolean {
  return status === USER_STATUS.ACTIVE;
}

export function hasVerifiedEmail(emailVerifiedAt: Date | null): boolean {
  return emailVerifiedAt !== null;
}

/** Who may hold a login session: an ACTIVE account with a proven email. Never a guest. */
export function canHoldSession(
  user: Pick<User, 'accountType' | 'status' | 'emailVerifiedAt'>,
): boolean {
  return (
    user.accountType === ACCOUNT_TYPE.REGISTERED &&
    isActiveUserStatus(user.status) &&
    hasVerifiedEmail(user.emailVerifiedAt)
  );
}
