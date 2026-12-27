import type { AuthSessionResponse } from '@app/contracts';
import type { AuthSession } from '../../../application/auth/authentication.service';
import { toPublicUserMessage } from '../../../application/users/users.mapper';

export function toAuthSessionResponse(
  session: AuthSession,
): AuthSessionResponse {
  return {
    user: toPublicUserMessage(session.user),
    accessCredential: session.accessToken,
    refreshCredential: session.refreshToken,
    tokenType: session.tokenType,
    expiresInSeconds: session.expiresInSeconds,
    refreshExpiresInSeconds: session.refreshExpiresInSeconds,
  };
}
