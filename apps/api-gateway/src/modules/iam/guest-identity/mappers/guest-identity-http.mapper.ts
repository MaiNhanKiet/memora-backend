import {
  GUEST_EMAIL_OUTCOME,
  GUEST_VERIFICATION_OUTCOME,
  type ConfirmGuestIdentityVerificationResponse,
  type EmailCodeChallenge,
  type VerifyGuestEmailResponse,
} from '@app/contracts';
import type {
  EmailCodeChallengeDto,
  GuestEmailResponseDto,
} from '../dto/response/guest-email.response.dto';
import type { GuestVerificationResponseDto } from '../dto/response/guest-verification.response.dto';

/** ACCOUNT_EXISTS never carries a user id or an access token. */
export function toGuestVerificationResponse(
  result: ConfirmGuestIdentityVerificationResponse,
): GuestVerificationResponseDto {
  const { outcome, phone } = result;
  if (outcome === GUEST_VERIFICATION_OUTCOME.GUEST_VERIFIED) {
    return {
      outcome,
      phone,
      userId: result.userId,
      guestAccessToken: result.guestAccessToken,
      guestAccessExpiresInSeconds: result.guestAccessExpiresInSeconds,
    };
  }
  const { guestSessionToken, guestSessionExpiresAt } = result;
  return {
    outcome,
    phone,
    ...(guestSessionToken ? { guestSessionToken, guestSessionExpiresAt } : {}),
  };
}

/** Only a guest gets an access. */
export function toGuestEmailResponse({
  outcome,
  guestAccessToken,
  guestAccessExpiresInSeconds,
}: VerifyGuestEmailResponse): GuestEmailResponseDto {
  const isGuest = outcome === GUEST_EMAIL_OUTCOME.GUEST_VERIFIED;
  return {
    outcome,
    guestAccessToken: isGuest ? (guestAccessToken ?? null) : null,
    guestAccessExpiresInSeconds: isGuest
      ? (guestAccessExpiresInSeconds ?? null)
      : null,
  };
}

export function toEmailCodeChallengeDto({
  challengeId,
  expiresInSeconds,
  retryAfterSeconds,
}: EmailCodeChallenge): EmailCodeChallengeDto {
  return { challengeId, expiresInSeconds, retryAfterSeconds };
}
