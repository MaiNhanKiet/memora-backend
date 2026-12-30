import {
  ADDRESS_LOOKUP_UNAVAILABLE,
  AR_SCAN_UNAVAILABLE,
  ASSET_REASONS,
  BLANK_REASONS,
  CATALOG_REASONS,
  CLAIM_REASONS,
  CONSULTATION_ERROR_CODES,
  DELIVERY_REASONS,
  ENGRAVING_REASONS,
  IAM_ERROR,
  KNOWLEDGE_REASONS,
  MEMORY_REASONS,
  ORDER_REASONS,
  REFUND_REASONS,
  SETTING_REASONS,
  SHIPPER_TRIP_REASONS,
  WORK_ORDER_REASONS,
} from '@app/contracts';
import { MOBILE_LOGIN_UNAVAILABLE } from '../modules/iam/auth/mobile/google-mobile-links';

/**
 * 503/504 of the consultation chat and 503 of address lookups, mobile login, the AR scan, phone
 * verification, file storage, catalog file checks, the settings a price needs, the styles of a sound
 * wave, the blanks made by AI, PayOS, its payouts, the road distance, the driving times, who is a
 * Jeweler or a shipper, who stands at the counter, the codes of the deliveries and of the repaired
 * rings, the shared memories and the queue of the knowledge documents keep their stable code so clients can
 * retry or fall back. Every other 5xx is masked by `HttpExceptionFilter`.
 */
export const PUBLIC_SERVER_ERROR_MESSAGES: readonly string[] = [
  ...CONSULTATION_ERROR_CODES,
  ADDRESS_LOOKUP_UNAVAILABLE,
  MOBILE_LOGIN_UNAVAILABLE,
  AR_SCAN_UNAVAILABLE,
  IAM_ERROR.PHONE_VERIFICATION_UNAVAILABLE,
  ASSET_REASONS.STORAGE_UNAVAILABLE,
  CATALOG_REASONS.ASSET_CHECK_UNAVAILABLE,
  SETTING_REASONS.UNAVAILABLE,
  ENGRAVING_REASONS.WORKER_UNAVAILABLE,
  BLANK_REASONS.UNAVAILABLE,
  BLANK_REASONS.TRY_AGAIN,
  ORDER_REASONS.PAYMENT_UNAVAILABLE,
  ORDER_REASONS.ROUTING_UNAVAILABLE,
  REFUND_REASONS.PAYOUT_UNAVAILABLE,
  WORK_ORDER_REASONS.STAFF_UNAVAILABLE,
  CLAIM_REASONS.IDENTITY_UNAVAILABLE,
  CLAIM_REASONS.PICKUP_CODE_UNAVAILABLE,
  DELIVERY_REASONS.ROUTE_UNAVAILABLE,
  SHIPPER_TRIP_REASONS.CODES_UNAVAILABLE,
  MEMORY_REASONS.SHARE_UNAVAILABLE,
  KNOWLEDGE_REASONS.QUEUE_UNAVAILABLE,
];
