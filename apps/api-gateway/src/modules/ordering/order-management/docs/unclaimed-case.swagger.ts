import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  UnclaimedCaseDecisionResultDto,
  UnclaimedCaseDto,
} from '../dto/unclaimed-case.dto';

export function ApiListUnclaimedCases() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[ORDER-ADMIN] List open unclaimed cases held at the Store (pickup, or delivery returned to the Store; 30 days)',
      description:
        'Needs role MANAGER and ORDER_MANAGE_OPERATIONS. Orders with a day 30 case that is OPEN, or EXTENDED until the new deadline passes (then OPEN again). Oldest case first.',
    }),
    ApiSuccessResponse({
      type: UnclaimedCaseDto,
      isArray: true,
      paginated: true,
      status: 200,
    }),
    ApiBadRequestResponse({ description: 'Invalid state, page or limit' }),
  );
}

export function ApiDecideUnclaimedCase() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[ORDER-ADMIN] Decide an unclaimed case held at the Store (pickup or returned delivery)',
      description:
        'Needs role MANAGER and ORDER_MANAGE_OPERATIONS. EXTEND sets a new deadline (max 30 days) with one customer reminder 3 days before it (skipped when closer) and re-opens the case for the Manager at the deadline. FOLLOW_UP records a contact or reschedule note and keeps the case OPEN. CANCEL cancels an order that is not fully paid through the post-Lock cancellation (deduction never above the amount paid, refund of the rest); the disposition is audit only. Repeat the same requestId to retry safely.',
    }),
    ApiSuccessResponse({ type: UnclaimedCaseDecisionResultDto, status: 200 }),
    ApiBadRequestResponse({
      description:
        'Invalid decision, reason, extendedUntil (must be after now and within 30 days), disposition or cost evidence',
    }),
    ApiNotFoundResponse({
      description:
        'UNCLAIMED_CASE_NOT_FOUND: the order never reached day 30 of pickup',
    }),
    ApiConflictResponse({
      description:
        'UNCLAIMED_CASE_NOT_OPEN (extended, cancelled or handed over), UNCLAIMED_CASE_NOT_STORE_HELD (delivery order not returned to the Store), ORDER_FULLY_PAID (CANCEL of a fully paid order), UNCLAIMED_REQUEST_ID_IN_USE, or the Commerce cancellation conflicts with the order',
    }),
    ApiServiceUnavailableResponse({
      description:
        'Commerce or Operations is unavailable; retry with the same requestId',
    }),
  );
}
