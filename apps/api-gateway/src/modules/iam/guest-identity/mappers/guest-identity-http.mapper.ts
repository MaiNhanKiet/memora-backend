import {
  GUEST_VERIFICATION_OUTCOME,
  type ConfirmGuestIdentityVerificationResponse,
} from '@app/contracts';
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
