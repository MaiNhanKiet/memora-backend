import {
  BadRequestException,
  ConflictException,
  PreconditionFailedException,
} from '@nestjs/common';
import { NotificationDomainError } from '../domain/notification-domain.error';

/**
 * Reason codes travel as the exception message (same convention as Knowledge):
 * INVALID -> 400 INVALID_ARGUMENT, PRECONDITION -> 412 FAILED_PRECONDITION,
 * conflict -> 409 ALREADY_EXISTS.
 */
export const notificationErrors = {
  conflict: (reason: string) => new ConflictException(reason),
  fromDomain: (error: NotificationDomainError) =>
    error.kind === 'PRECONDITION'
      ? new PreconditionFailedException(error.reason)
      : new BadRequestException(error.reason),
};
