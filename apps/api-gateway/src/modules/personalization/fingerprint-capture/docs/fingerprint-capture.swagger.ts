import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { ConsentListResponseDto } from '../../consent/dto/consent.response.dto';
import { CaptureAttemptImageResponseDto } from '../dto/capture-attempt-image.response.dto';
import {
  CaptureSessionResponseDto,
  NextCaptureAttemptResponseDto,
} from '../dto/capture-session.response.dto';

function commonErrors(badRequest: string, notFound: string, conflict: string) {
  return [
    ApiBearerAuth(),
    ApiBadRequestResponse({ description: badRequest }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing SOURCE_CAPTURE' }),
    ApiNotFoundResponse({ description: notFound }),
    ApiConflictResponse({ description: conflict }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  ];
}

export function ApiCreateCaptureSessionDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-005] Create a fingerprint capture session (Store Staff)',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. Status starts as CREATED; the device is told to start over MQTT. Optional requestId (UUID) makes a retry safe: the same requestId with the same data returns the same session without a new start command; with other data it is 409 REQUEST_ID_IN_USE. The response carries pendingCommand (PUBLISHED after the start command).',
    }),
    ...commonErrors(
      'Validation failed, or reason UNKNOWN_DEVICE in the message',
      'Message carries the reason: ORDER_NOT_FOUND, CONSENT_NOT_FOUND',
      'Message carries the reason: P1_NOT_PAID, CONSENT_NOT_ACCEPTED, CONSENT_TYPE_MISMATCH, PACKAGE_MISMATCH, SESSION_ALREADY_OPEN, SOURCE_ALREADY_CAPTURED, REQUEST_ID_IN_USE',
    ),
    ApiSuccessResponse({
      type: CaptureSessionResponseDto,
      status: 201,
      description: 'Capture session created',
    }),
  );
}

export function ApiGetCaptureSessionDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-006] Get a fingerprint capture session (Store Staff)',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. Polled by the store tablet; several attempts can be PENDING_REVIEW at once (up to 3); applies lazy expiry. Attempts show result (PENDING_REVIEW while waiting for the staff), qualityScore and a threshold suggestion. Never returns images or biometric data. pendingCommand { attemptNo, status, issuedAt, deliveredAt } shows the command the device was last asked for while the session is open: PUBLISHED (no sample yet) then SAMPLE_RECEIVED; DELIVERED is not produced (the device sends no acknowledgement).',
    }),
    ...commonErrors(
      'Validation failed',
      'Message carries the reason: SESSION_NOT_FOUND',
      'Conflict',
    ),
    ApiSuccessResponse({
      type: CaptureSessionResponseDto,
      description: 'Capture session',
    }),
  );
}

export function ApiCompleteCaptureSessionDocs() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[PERSO-008] Complete a fingerprint capture session by choosing an attempt (Store Staff)',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. Body attemptNo (1..3) names the PENDING_REVIEW attempt the staff accepts after viewing its image; the quality threshold is only a suggestion. The other PENDING_REVIEW attempts become not selected (NOT_SELECTED) and their images are deleted. Idempotent with the same attemptNo when already COMPLETED; another attemptNo returns 409 SESSION_NOT_OPEN.',
    }),
    ...commonErrors(
      'Validation failed (attemptNo must be an integer 1..3)',
      'Message carries the reason: SESSION_NOT_FOUND, ATTEMPT_NOT_FOUND',
      'Message carries the reason: ATTEMPT_NOT_REVIEWABLE, SESSION_NOT_OPEN, SESSION_EXPIRED, CONSENT_NOT_ACCEPTED, RING_ITEM_ALREADY_BOUND',
    ),
    ApiSuccessResponse({
      type: CaptureSessionResponseDto,
      description: 'Session COMPLETED with acceptedSourceId',
    }),
  );
}

export function ApiGetCaptureAttemptImageDocs() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[PERSO-026] Get a capture attempt image URL for staff review (Store Staff)',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. Returns a presigned URL valid 60 seconds for the image of a PENDING_REVIEW attempt (attemptNo 1..3) of an open (IN_PROGRESS, not expired) session. Several attempts can be PENDING_REVIEW at once: the staff reviews their images, then picks one by completing the session with that attemptNo (the others become NOT_SELECTED), or rejects attempts one by one. The response is sent with Cache-Control: no-store; the URL must not be cached or logged.',
    }),
    ...commonErrors(
      'Validation failed (sessionId must be a UUID, attemptNo an integer 1..3)',
      'Message carries the reason: SESSION_NOT_FOUND, ATTEMPT_NOT_FOUND',
      'Message carries the reason: ATTEMPT_NOT_REVIEWABLE, SESSION_NOT_OPEN, SESSION_EXPIRED',
    ),
    ApiSuccessResponse({
      type: CaptureAttemptImageResponseDto,
      description: 'Short-lived image URL (Cache-Control: no-store)',
    }),
  );
}

export function ApiRejectCaptureAttemptDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-027] Reject a pending capture attempt (Store Staff)',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. No body. The PENDING_REVIEW attempt becomes REJECTED (STAFF_REJECTED), its image is deleted and it still counts as used; the session becomes FAILED when no attempts remain, otherwise it stays IN_PROGRESS.',
    }),
    ...commonErrors(
      'Validation failed (sessionId must be a UUID, attemptNo an integer 1..3)',
      'Message carries the reason: SESSION_NOT_FOUND, ATTEMPT_NOT_FOUND',
      'Message carries the reason: ATTEMPT_NOT_REVIEWABLE, SESSION_NOT_OPEN, SESSION_EXPIRED',
    ),
    ApiSuccessResponse({
      type: CaptureSessionResponseDto,
      description: 'Updated capture session',
    }),
  );
}

export function ApiNextCaptureAttemptDocs() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[PERSO-028] Ask the device for the next capture attempt (Store Staff)',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. Optional body { requestId (UUID) }: the same requestId on the same session returns the session without publishing a new command, on another session it is 409 REQUEST_ID_IN_USE. While the previous command still waits for its sample (pendingCommand.status PUBLISHED) the answer is 409 ATTEMPT_PENDING. A revoked consent is 409 CONSENT_REVOKED: no command is published and the session is cancelled. Asks the device over MQTT to capture another attempt while earlier attempts stay PENDING_REVIEW for the staff to compare. Returns the session plus commandDelivered: false when the command could not be published to the device (the session is still valid).',
    }),
    ...commonErrors(
      'Validation failed (sessionId must be a UUID)',
      'Message carries the reason: SESSION_NOT_FOUND',
      'Message carries the reason: SESSION_NOT_OPEN, SESSION_EXPIRED, ATTEMPT_ALREADY_ACCEPTED, MAX_ATTEMPTS_REACHED, CONSENT_REVOKED, ATTEMPT_PENDING, REQUEST_ID_IN_USE',
    ),
    ApiSuccessResponse({
      type: NextCaptureAttemptResponseDto,
      description: 'Capture session after the next attempt was requested',
    }),
  );
}

export function ApiCloseCaptureSessionDocs() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[PERSO-029] Close a capture session without choosing (Store Staff)',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. No body. Ends the session without choosing an attempt: status becomes CANCELLED and pending attempt images are deleted. Idempotent for an already CANCELLED session.',
    }),
    ...commonErrors(
      'Validation failed (sessionId must be a UUID)',
      'Message carries the reason: SESSION_NOT_FOUND',
      'Message carries the reason: SESSION_NOT_OPEN',
    ),
    ApiSuccessResponse({
      type: CaptureSessionResponseDto,
      description: 'Session CANCELLED',
    }),
  );
}

export function ApiRetrySourceProcessingDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-040] Re-run processing of a failed fingerprint source',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. For a temporary processing failure: the stored image is processed again, at most 3 times per source. For a bad image open a new capture session instead. The sourceId is acceptedSourceId of the capture session.',
    }),
    ApiBearerAuth(),
    ApiBadRequestResponse({ description: 'Validation failed' }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing SOURCE_CAPTURE' }),
    ApiNotFoundResponse({ description: 'SOURCE_NOT_FOUND' }),
    ApiConflictResponse({
      description:
        'SOURCE_NOT_READY, CONSENT_NOT_ACCEPTED, SESSION_ALREADY_OPEN or RETRY_LIMIT_REACHED',
    }),
    ApiServiceUnavailableResponse({ description: 'Operations is unavailable' }),
  );
}

export function ApiListOrderCaptureSessionsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-043] List the capture sessions of an order',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. Newest first, at most 50, same body as PERSO-006 including sourceStatus. No images or files.',
    }),
    ApiBearerAuth(),
    ApiBadRequestResponse({ description: 'Validation failed' }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing SOURCE_CAPTURE' }),
    ApiNotFoundResponse({ description: 'ORDER_NOT_FOUND' }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiListActiveOrderConsentsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-044] Staff read of the active consents of an order',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE (the one that opens a capture session). Returns only ACCEPTED consents, newest first: consentId, consentType, policyVersion, acceptedAt and ringItemIds (the ring items allowed for capture). No evidence or biometric data. An order without active consent returns an empty list.',
    }),
    ApiBearerAuth(),
    ApiBadRequestResponse({ description: 'Validation failed' }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing SOURCE_CAPTURE' }),
    ApiSuccessResponse({
      type: ConsentListResponseDto,
      description: 'Active consents of the order',
    }),
    ApiServiceUnavailableResponse({ description: 'Operations is unavailable' }),
  );
}
