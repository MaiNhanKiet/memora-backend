import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import {
  ENGRAVING_REASONS,
  ORDER_REASONS,
  PRINT_CAPTURE_REASONS,
  RING_ENGRAVING_REASONS,
} from '@app/contracts';

const NOT_FOUND: ReadonlySet<string> = new Set([
  ORDER_REASONS.NOT_FOUND,
  ORDER_REASONS.RING_NOT_FOUND,
  ENGRAVING_REASONS.SOURCE_NOT_FOUND,
  RING_ENGRAVING_REASONS.NOT_FOUND,
  PRINT_CAPTURE_REASONS.SESSION_NOT_FOUND,
  PRINT_CAPTURE_REASONS.ATTEMPT_NOT_FOUND,
  PRINT_CAPTURE_REASONS.DEVICE_NOT_REGISTERED,
]);
const INVALID: ReadonlySet<string> = new Set([
  PRINT_CAPTURE_REASONS.DEVICE_UNKNOWN,
  PRINT_CAPTURE_REASONS.ATTEMPT_UNPARSEABLE,
]);
/** Something has to be shown to the customer, or done by them, first. */
const NOT_READY: ReadonlySet<string> = new Set([
  ENGRAVING_REASONS.CONSENT_VERSION_OUTDATED,
  ENGRAVING_REASONS.SOURCE_NOT_READY,
  RING_ENGRAVING_REASONS.CONTENT_MISSING,
  PRINT_CAPTURE_REASONS.CONSENT_REQUIRED,
]);

export function refusal(code: string): HttpException {
  if (NOT_FOUND.has(code)) return new NotFoundException(code);
  if (INVALID.has(code)) return new BadRequestException(code);
  if (NOT_READY.has(code)) return new PreconditionFailedException(code);
  if (code === PRINT_CAPTURE_REASONS.TOO_MANY_WAITING_PULLS) {
    return new HttpException(code, HttpStatus.TOO_MANY_REQUESTS);
  }
  return new ConflictException(code);
}
