import {
  ConflictException,
  NotFoundException,
  PreconditionFailedException,
  type HttpException,
} from '@nestjs/common';
import {
  ORDER_REASONS,
  REFUND_REASONS,
  RING_ENGRAVING_REASONS,
  SHORTAGE_REASONS,
} from '@app/contracts';

const NOT_FOUND: ReadonlySet<string> = new Set([
  ORDER_REASONS.NOT_FOUND,
  ORDER_REASONS.RING_NOT_FOUND,
  ORDER_REASONS.PAYMENT_NOT_FOUND,
  ORDER_REASONS.PICKUP_CODE_INVALID,
  RING_ENGRAVING_REASONS.NOT_FOUND,
  SHORTAGE_REASONS.NOT_FOUND,
]);
const NOT_AGREED: ReadonlySet<string> = new Set([
  ORDER_REASONS.ENGRAVING_NOT_CONFIRMED,
  ORDER_REASONS.STORE_VISIT_NOT_ACCEPTED,
  ORDER_REASONS.TERMS_NOT_ACCEPTED,
  ORDER_REASONS.DROP_NOT_AGREED,
  ORDER_REASONS.DELIVERY_DATE_REQUIRED,
  REFUND_REASONS.NAME_NOT_CONFIRMED,
  REFUND_REASONS.EVIDENCE_NOT_USABLE,
  ORDER_REASONS.CANCEL_NEEDS_CUSTOMER_AGREEMENT,
  ORDER_REASONS.REWORK_RINGS_REQUIRED,
]);

export function refusal(code: string): HttpException {
  if (NOT_FOUND.has(code)) return new NotFoundException(code);
  if (NOT_AGREED.has(code)) return new PreconditionFailedException(code);
  return new ConflictException(code);
}
