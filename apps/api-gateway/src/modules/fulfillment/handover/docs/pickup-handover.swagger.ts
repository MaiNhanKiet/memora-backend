import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  DeliveryQrReissueChallengeDto,
  ReissueDeliveryQrResultDto,
  PickupSessionDto,
  PickupSessionDetailDto,
  PickupSessionSummaryListDto,
  PickupReceiptDto,
  PickupProgressDto,
  PickupExceptionDto,
  PickupExceptionListDto,
} from '../dto/pickup-handover.dto';

export function ApiDeliveryQrReissue(challenge = false) {
  return applyDecorators(
    ApiOperation({
      summary: challenge
        ? 'Request an email OTP to replace a delivery or store pickup QR'
        : 'Replace a delivery or store pickup QR with a verified email OTP',
    }),
    challenge
      ? ApiSuccessResponse({ type: DeliveryQrReissueChallengeDto, status: 202 })
      : ApiSuccessResponse({ type: ReissueDeliveryQrResultDto, status: 200 }),
    ApiNotFoundResponse(),
    ApiUnauthorizedResponse({ description: 'The OTP is invalid or expired' }),
    ApiConflictResponse({
      description:
        'The session or appointment changed, the pickup is not for today, or the QR is still being verified',
    }),
    ApiTooManyRequestsResponse(),
  );
}

export function ApiReadPickupSessionForStaff() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: 'Read the state of a store pickup session (no QR token)',
    }),
    ApiSuccessResponse({ type: PickupSessionDetailDto, status: 200 }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
    ApiNotFoundResponse({ description: 'Pickup session not found' }),
  );
}

export function ApiListPickupSessionsForStaff() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        'List the store pickup sessions of an order, newest first (no QR token)',
    }),
    ApiSuccessResponse({ type: PickupSessionSummaryListDto, status: 200 }),
    ApiBadRequestResponse({ description: 'orderId is required' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
  );
}

export function ApiCreatePickupSession() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-001] Start or reuse a store pickup session',
    }),
    ApiSuccessResponse({ type: PickupSessionDto, status: 201 }),
    ApiBadRequestResponse({ description: 'Invalid request' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
    ApiNotFoundResponse({ description: 'Resource not found' }),
    ApiConflictResponse({
      description: 'The operation is invalid for the current state',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiReadPickupSession() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[FULFI-002] Read a pickup session and its live QR as the order owner',
    }),
    ApiSuccessResponse({ type: PickupSessionDto, status: 200 }),
    ApiBadRequestResponse({ description: 'Invalid request' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
    ApiNotFoundResponse({ description: 'Resource not found' }),
    ApiConflictResponse({
      description: 'The operation is invalid for the current state',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiVerifyPickup() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-003] Verify the pickup recipient using the one-time QR',
    }),
    ApiSuccessResponse({ type: PickupSessionDto, status: 200 }),
    ApiBadRequestResponse({ description: 'Invalid request' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
    ApiNotFoundResponse({ description: 'Resource not found' }),
    ApiConflictResponse({
      description: 'The operation is invalid for the current state',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiCompletePickup() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[FULFI-004] Record full-order pickup and synchronize the order',
    }),
    ApiSuccessResponse({ type: PickupReceiptDto, status: 200 }),
    ApiBadRequestResponse({ description: 'Invalid request' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
    ApiNotFoundResponse({ description: 'Resource not found' }),
    ApiConflictResponse({
      description: 'The operation is invalid for the current state',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiReadPickupStatus() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[FULFI-005] Read pickup or delivery progress as the order owner',
    }),
    ApiSuccessResponse({ type: PickupProgressDto, status: 200 }),
    ApiBadRequestResponse({ description: 'Invalid request' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
    ApiNotFoundResponse({ description: 'Resource not found' }),
    ApiConflictResponse({
      description: 'The operation is invalid for the current state',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiReportPickupException() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiConsumes('application/json', 'multipart/form-data'),
    ApiOperation({
      summary:
        '[MF03-PICKUP01] Report a missing or damaged ring at the Store counter before handover',
      description:
        'Needs PICKUP_HANDOVER. Only a PICKUP order in READY_FOR_HANDOVER that has not been handed over. ' +
        'Send JSON, or multipart/form-data with the same fields plus an optional `file` evidence photo (JPEG, PNG or WebP, up to 3 MB). ' +
        'In one transaction it cancels the open pickup session and its QR (revokedSessionIds), opens the handover recovery ' +
        '(one HANDOVER_DAMAGE_EXCEPTION per ring, decided by the Manager in Final QC with PROCEED or REWORK) and records the exception. ' +
        'The order stays not handed over: Complete Handover and a new QR answer 409 until the recovery closes and the order is READY_FOR_HANDOVER again; ' +
        'the customer status reads RECOVERY_IN_PROGRESS. A DELIVERY order uses the dispatch exception of its trip instead. ' +
        'The same requestId with the same data returns the same exception again.',
    }),
    ApiSuccessResponse({ type: PickupExceptionDto, status: 201 }),
    ApiBadRequestResponse({
      description:
        'INVALID_PICKUP_EXCEPTION (ids, issueCode, 1-2 unique ringItemIds, note 1-1000) or INVALID_EVIDENCE_PHOTO',
    }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'PICKUP_HANDOVER is required' }),
    ApiNotFoundResponse({ description: 'Order not found' }),
    ApiConflictResponse({
      description:
        'PICKUP_ORDER_REQUIRED (DELIVERY order), ORDER_NOT_READY_FOR_HANDOVER, ORDER_PICKUP_BLOCKED, ' +
        'ORDER_CANCELLATION_IN_PROGRESS, HANDOVER_ALREADY_COMPLETED, RING_EXCEPTION_ALREADY_OPEN, RING_NOT_IN_ORDER, ' +
        'RING_FINAL_QC_NOT_CURRENT, CONFIRMED_RING_VERSIONS_MISSING, REQUEST_ID_IN_USE (same requestId, other data)',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations, Commerce or object storage is unavailable',
    }),
  );
}

export function ApiListPickupExceptions() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[MF03-PICKUP01] List the pickup ring exceptions of an order with their recovery state',
      description:
        'Needs PICKUP_HANDOVER. Newest first. status=OPEN (default) lists the exceptions whose handover recovery is still open (RECOVERY_IN_PROGRESS); status=ALL also lists RECOVERED ones. ' +
        'Each item carries its ring items, recovery and production exception ids, and evidenceUrl, a signed URL valid 5 minutes when a photo was attached.',
    }),
    ApiSuccessResponse({ type: PickupExceptionListDto, status: 200 }),
    ApiBadRequestResponse({ description: 'Invalid order id or status' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'PICKUP_HANDOVER is required' }),
    ApiNotFoundResponse({ description: 'Order not found' }),
  );
}

export function ApiReadPickupException() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[MF03-PICKUP01] Read a pickup ring exception and its recovery state',
      description:
        'Needs PICKUP_HANDOVER. status is RECOVERY_IN_PROGRESS until Final QC closes the recovery and the order is READY_FOR_HANDOVER again, then RECOVERED. ' +
        'evidenceUrl is a signed URL valid 5 minutes when a photo was attached.',
    }),
    ApiSuccessResponse({ type: PickupExceptionDto, status: 200 }),
    ApiBadRequestResponse({ description: 'Invalid ids' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'PICKUP_HANDOVER is required' }),
    ApiNotFoundResponse({
      description:
        'PICKUP_EXCEPTION_NOT_FOUND (also when it belongs to another order)',
    }),
  );
}
