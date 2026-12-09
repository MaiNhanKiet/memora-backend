import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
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
