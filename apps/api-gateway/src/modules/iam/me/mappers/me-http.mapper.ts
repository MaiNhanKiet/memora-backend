import {
  PHONE_VERIFICATION_STATUS,
  type VerifyMyPhoneResponse,
} from '@app/contracts';
import { toPublicUserResponse } from '../../auth/mappers/auth-http.mapper';
import type { VerifyMyPhoneResponseDto } from '../dto/response/verify-my-phone.response.dto';

export function toVerifyMyPhoneResponse(
  result: VerifyMyPhoneResponse,
): VerifyMyPhoneResponseDto {
  const { status, phone, guestData, user } = result;
  if (status === PHONE_VERIFICATION_STATUS.CONSENT_REQUIRED) {
    return {
      status,
      phone,
      guestData: {
        orderCount: guestData?.orderCount ?? 0,
        designCount: guestData?.designCount ?? 0,
        claimCount: guestData?.claimCount ?? 0,
      },
    };
  }
  return {
    status,
    phone,
    mergedGuestData: result.mergedGuestData,
    ...(user === undefined ? {} : { user: toPublicUserResponse(user) }),
  };
}
