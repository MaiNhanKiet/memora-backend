import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

/**
 * Reason codes travel as the exception message (same convention as Placement).
 * 400 INVALID_ARGUMENT, 404 NOT_FOUND, 409 ALREADY_EXISTS (Gateway: 409), 503 UNAVAILABLE.
 * COMMERCE_UNAVAILABLE (503) comes from the Commerce adapters in `shared/order-context`.
 */
export const ChangeRequestReason = {
  INVALID_ORDER_ID: 'INVALID_ORDER_ID',
  INVALID_RING_ITEM_ID: 'INVALID_RING_ITEM_ID',
  INVALID_CHANGE_REQUEST_ID: 'INVALID_CHANGE_REQUEST_ID',
  INVALID_REASON: 'INVALID_REASON',
  INVALID_REQUESTED_CHANGES: 'INVALID_REQUESTED_CHANGES',
  INVALID_STATUS: 'INVALID_STATUS',
  INVALID_DECISION: 'INVALID_DECISION',
  NOTES_REQUIRED: 'NOTES_REQUIRED',
  INVALID_NOTES: 'INVALID_NOTES',
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  RING_ITEM_NOT_FOUND: 'RING_ITEM_NOT_FOUND',
  CHANGE_REQUEST_NOT_FOUND: 'CHANGE_REQUEST_NOT_FOUND',
  CHANGE_REQUEST_NOT_ALLOWED: 'CHANGE_REQUEST_NOT_ALLOWED',
  ORDER_LOCKED: 'ORDER_LOCKED',
  CHANGE_REQUEST_ALREADY_SUBMITTED: 'CHANGE_REQUEST_ALREADY_SUBMITTED',
  CHANGE_REQUEST_ALREADY_DECIDED: 'CHANGE_REQUEST_ALREADY_DECIDED',
  CHANGE_REQUEST_STALE: 'CHANGE_REQUEST_STALE',
} as const;

export const changeRequestErrors = {
  invalid: (reason: string) => new BadRequestException(reason),
  notFound: (reason: string) => new NotFoundException(reason),
  conflict: (reason: string) => new ConflictException(reason),
};
