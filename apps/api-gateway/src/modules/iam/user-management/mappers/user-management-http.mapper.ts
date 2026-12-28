import type {
  ProvisionUserResponse,
  PublicUserMessage,
  ResetUserPasswordResponse,
} from '@app/contracts';
import type { AdminUserResponseDto } from '../dto/response/admin-user.response.dto';
import type { ProvisionUserResponseDto } from '../dto/response/provision-user.response.dto';
import type { ResetUserPasswordResponseDto } from '../dto/response/reset-user-password.response.dto';

/** An empty password on the wire means the Admin chose it, so there is nothing to show. */
export function toProvisionUserResponse({
  initialPassword,
  ...account
}: ProvisionUserResponse): ProvisionUserResponseDto {
  return { ...account, ...(initialPassword ? { initialPassword } : {}) };
}

export function toResetUserPasswordResponse({
  userId,
  temporaryPassword,
}: ResetUserPasswordResponse): ResetUserPasswordResponseDto {
  return { userId, ...(temporaryPassword ? { temporaryPassword } : {}) };
}

export function toAdminUserResponse(
  user: PublicUserMessage,
): AdminUserResponseDto {
  // An empty string on the wire means "none".
  const { emailVerifiedAt, phoneVerifiedAt, lastLoginAt } = user;
  return {
    id: user.id,
    fullName: user.fullName,
    accountType: user.accountType,
    status: user.status,
    ...(user.email ? { email: user.email } : {}),
    ...(emailVerifiedAt ? { emailVerifiedAt } : {}),
    ...(user.phone ? { phoneMasked: maskPhone(user.phone) } : {}),
    ...(phoneVerifiedAt ? { phoneVerifiedAt } : {}),
    hasPassword: user.hasPassword,
    googleLinked: user.googleLinked,
    roleCodes: user.roleCodes ?? [],
    ...(lastLoginAt ? { lastLoginAt } : {}),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** `+84912345678` becomes `+84******678`: enough to recognise a caller, not to call them. */
export function maskPhone(phone: string): string {
  const head = phone.slice(0, 3);
  const tail = phone.slice(-3);
  return `${head}${'*'.repeat(Math.max(phone.length - 6, 3))}${tail}`;
}
