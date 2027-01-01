import {
  GUEST_VERIFICATION_OUTCOME,
  type EmailCodeChallenge,
  type VerifyGuestEmailResponse,
} from '@app/contracts';
import type {
  EmailCodeChallengeDto,
  GuestVerificationResponseDto,
} from '../dto/response/guest-identity.response.dto';

/** ACCOUNT_EXISTS never carries a user id or an access token. */
export function toGuestVerificationResponse({
  outcome,
  email,
  userId,
  guestAccessToken,
  guestAccessExpiresInSeconds,
}: VerifyGuestEmailResponse): GuestVerificationResponseDto {
  return outcome === GUEST_VERIFICATION_OUTCOME.GUEST_VERIFIED
    ? { outcome, email, userId, guestAccessToken, guestAccessExpiresInSeconds }
    : { outcome, email };
}

export function toEmailCodeChallengeDto({
  challengeId,
  expiresInSeconds,
  retryAfterSeconds,
}: EmailCodeChallenge): EmailCodeChallengeDto {
  return { challengeId, expiresInSeconds, retryAfterSeconds };
}
