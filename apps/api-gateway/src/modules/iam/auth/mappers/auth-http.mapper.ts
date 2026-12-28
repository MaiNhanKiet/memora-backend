import type { AuthSessionResponse, PublicUserMessage } from '@app/contracts';
import type { AuthSessionResponseDto } from '../dto/response/auth-session.response.dto';
import type { PublicUserResponseDto } from '../dto/response/public-user.response.dto';

export function toPublicUserResponse(
  user: PublicUserMessage,
): PublicUserResponseDto {
  // An empty string on the wire means "none".
  const { emailVerifiedAt, phoneVerifiedAt, lastLoginAt } = user;
  return {
    id: user.id,
    fullName: user.fullName,
    accountType: user.accountType,
    status: user.status,
    ...(user.email ? { email: user.email } : {}),
    emailVerified: Boolean(emailVerifiedAt),
    ...(emailVerifiedAt ? { emailVerifiedAt } : {}),
    ...(user.phone ? { phone: user.phone } : {}),
    phoneVerified: Boolean(phoneVerifiedAt),
    ...(phoneVerifiedAt ? { phoneVerifiedAt } : {}),
    hasPassword: user.hasPassword,
    googleLinked: user.googleLinked,
    ...(lastLoginAt ? { lastLoginAt } : {}),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function toAuthSessionHttp(
  session: AuthSessionResponse,
): AuthSessionResponseDto {
  return {
    user: toPublicUserResponse(session.user),
    accessToken: session.accessCredential,
    tokenType: session.tokenType,
    expiresInSeconds: session.expiresInSeconds,
  };
}
