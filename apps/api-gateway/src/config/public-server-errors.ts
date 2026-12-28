import {
  ADDRESS_LOOKUP_UNAVAILABLE,
  AR_SCAN_UNAVAILABLE,
  ASSET_REASONS,
  CATALOG_REASONS,
  CONSULTATION_ERROR_CODES,
  IAM_ERROR,
} from '@app/contracts';
import { MOBILE_LOGIN_UNAVAILABLE } from '../modules/iam/auth/mobile/google-mobile-links';

/**
 * 503/504 of the consultation chat and 503 of address lookups, mobile login, the AR scan, phone
 * verification, file storage and catalog file checks keep their stable code so clients can retry or
 * fall back. Every other 5xx is masked by `HttpExceptionFilter`.
 */
export const PUBLIC_SERVER_ERROR_MESSAGES: readonly string[] = [
  ...CONSULTATION_ERROR_CODES,
  ADDRESS_LOOKUP_UNAVAILABLE,
  MOBILE_LOGIN_UNAVAILABLE,
  AR_SCAN_UNAVAILABLE,
  IAM_ERROR.PHONE_VERIFICATION_UNAVAILABLE,
  ASSET_REASONS.STORAGE_UNAVAILABLE,
  CATALOG_REASONS.ASSET_CHECK_UNAVAILABLE,
];
