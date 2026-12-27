import type { AccountType, PublicUserMessage } from '@app/contracts';
import type { User } from '../../../generated/prisma/client';

/** A user without secrets: the hash and the Google subject become booleans. */
export type PublicUser = Omit<User, 'passwordHash' | 'googleSub'> & {
  hasPassword: boolean;
  googleLinked: boolean;
};

export function toPublicUser(user: User): PublicUser {
  const { passwordHash, googleSub, ...publicUser } = user;
  return {
    ...publicUser,
    hasPassword: passwordHash !== null,
    googleLinked: googleSub !== null,
  };
}

/** Wire form of a user. Shared by every RPC that returns one. */
export function toPublicUserMessage(user: PublicUser): PublicUserMessage {
  return {
    id: user.id,
    email: user.email ?? '',
    fullName: user.fullName,
    accountType: user.accountType as AccountType,
    status: user.status,
    hasPassword: user.hasPassword,
    googleLinked: user.googleLinked,
    ...(user.phone === null ? {} : { phone: user.phone }),
    ...optionalDate('emailVerifiedAt', user.emailVerifiedAt),
    ...optionalDate('phoneVerifiedAt', user.phoneVerifiedAt),
    ...optionalDate('lastLoginAt', user.lastLoginAt),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function optionalDate<K extends string>(
  key: K,
  value: Date | null,
): Partial<Record<K, string>> {
  return value === null
    ? {}
    : ({ [key]: value.toISOString() } as Record<K, string>);
}
