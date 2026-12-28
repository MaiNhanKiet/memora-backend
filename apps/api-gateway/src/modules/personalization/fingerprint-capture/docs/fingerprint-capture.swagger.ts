import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { CaptureAttemptImageResponseDto } from '../dto/capture-attempt-image.response.dto';
import {
  CaptureSessionResponseDto,
  NextCaptureAttemptResponseDto,
} from '../dto/capture-session.response.dto';

function ApiCaptureRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`fingerprint.capture\`. ${description}`,
    }),
    ApiBadRequestResponse({ description: 'The path or the body is not valid' }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
    ApiServiceUnavailableResponse(),
  );
}

const sessionNotFound = (more = '') =>
  ApiNotFoundResponse({
    description: `\`SESSION_NOT_FOUND\`: also for one that ended more than a day ago. ${more}`,
  });

const ATTEMPT_NOT_FOUND = '`ATTEMPT_NOT_FOUND`: no attempt has this number.';
const NOT_OPEN =
  '`SESSION_NOT_OPEN`, `SESSION_EXPIRED`: the session is over. `SESSION_BUSY`: its print is being stored right now.';

const ORDER_CONFLICTS =
  '`ORDER_NOT_PROCESSING`: the deposit is not paid, or the order is ready or over. `RING_ENGRAVING_NOT_A_FINGERPRINT`. `RING_ENGRAVING_CONFIRMED`: the customer has confirmed it, which is final.';

export function ApiCreateCaptureSessionDocs() {
  return applyDecorators(
    ApiCaptureRoute(
      'Start taking the print of a customer',
      'Show the consent text to the customer first. The device is told to start. `expiresAt` is the end of the session; its images are deleted however it ends.',
    ),
    ApiSuccessResponse({ type: CaptureSessionResponseDto, status: 201 }),
    ApiBadRequestResponse({
      description:
        'The body is not valid. `UNKNOWN_DEVICE`: not a device of the store.',
    }),
    ApiNotFoundResponse({
      description:
        '`ORDER_NOT_FOUND`. `RING_ENGRAVING_NOT_FOUND`: no engraving in this zone of this ring.',
    }),
    ApiConflictResponse({
      description: `\`SESSION_ALREADY_OPEN\`: the device or the order has another one; close it first. \`REQUEST_ID_IN_USE\`: the same id with another body. ${ORDER_CONFLICTS}`,
    }),
    ApiPreconditionFailedResponse({
      description:
        '`CONSENT_REQUIRED`: `consentAccepted` is false. `CONSENT_VERSION_OUTDATED`: the policy changed, show the new one and ask again.',
    }),
  );
}

export function ApiListOrderCaptureSessionsDocs() {
  return applyDecorators(
    ApiCaptureRoute(
      'The open session of an order',
      'None or one: to go on after the page was closed.',
    ),
    ApiSuccessResponse({ type: CaptureSessionResponseDto, isArray: true }),
  );
}

export function ApiGetCaptureSessionDocs() {
  return applyDecorators(
    ApiCaptureRoute(
      'One session',
      'Ask again every second or two while the customer is at the device. Never holds an image.',
    ),
    ApiSuccessResponse({ type: CaptureSessionResponseDto }),
    sessionNotFound(),
  );
}

export function ApiGetCaptureAttemptImageDocs() {
  return applyDecorators(
    ApiCaptureRoute(
      'The image of an attempt',
      'A link for one minute, while the session is open. Never keep or log it.',
    ),
    ApiSuccessResponse({ type: CaptureAttemptImageResponseDto }),
    sessionNotFound(ATTEMPT_NOT_FOUND),
    ApiConflictResponse({
      description: `\`ATTEMPT_NOT_REVIEWABLE\`: it has no image any more. ${NOT_OPEN}`,
    }),
    ApiServiceUnavailableResponse({
      description: '`ASSET_STORAGE_UNAVAILABLE`: call it again',
    }),
  );
}

export function ApiRejectCaptureAttemptDocs() {
  return applyDecorators(
    ApiCaptureRoute(
      'Reject an attempt',
      'Its image is deleted and it counts as used. After the last one the session is FAILED.',
    ),
    ApiSuccessResponse({ type: CaptureSessionResponseDto }),
    sessionNotFound(ATTEMPT_NOT_FOUND),
    ApiConflictResponse({
      description: `\`ATTEMPT_NOT_REVIEWABLE\`. ${NOT_OPEN}`,
    }),
  );
}

export function ApiNextCaptureAttemptDocs() {
  return applyDecorators(
    ApiCaptureRoute(
      'Ask the device for one more attempt',
      'Earlier attempts stay, so the staff can compare them.',
    ),
    ApiSuccessResponse({ type: NextCaptureAttemptResponseDto }),
    sessionNotFound(),
    ApiConflictResponse({
      description: `\`ATTEMPT_PENDING\`: the device was asked and has not answered. \`MAX_ATTEMPTS_REACHED\`. ${NOT_OPEN}`,
    }),
  );
}

export function ApiCloseCaptureSessionDocs() {
  return applyDecorators(
    ApiCaptureRoute(
      'End a session without a print',
      'Its images are deleted. Again: the same answer.',
    ),
    ApiSuccessResponse({ type: CaptureSessionResponseDto }),
    sessionNotFound(),
    ApiConflictResponse({ description: NOT_OPEN }),
  );
}

export function ApiCompleteCaptureSessionDocs() {
  return applyDecorators(
    ApiCaptureRoute(
      'Accept an attempt',
      'The print is cleaned, drawn with the frame and size of each engraving, and kept as a source of the customer. All engravings of the session then wait for the confirmation of the customer. This can take up to a minute. Again with the same attempt: the same answer.',
    ),
    ApiSuccessResponse({ type: CaptureSessionResponseDto }),
    sessionNotFound(
      `${ATTEMPT_NOT_FOUND} \`RING_ENGRAVING_NOT_FOUND\`: an engraving was dropped since.`,
    ),
    ApiConflictResponse({
      description: `\`ATTEMPT_NOT_REVIEWABLE\`. \`ATTEMPT_ALREADY_ACCEPTED\`: another one was. ${NOT_OPEN} ${ORDER_CONFLICTS}`,
    }),
    ApiUnprocessableEntityResponse({
      description:
        '`ENGRAVING_PRINT_UNREADABLE`: no fingerprint in the image. `ENGRAVING_PRINT_UNUSABLE`: too little of the finger for the frame, or the engraving is too small for its lines. Nothing was stored; reject the attempt and take another one.',
    }),
    ApiServiceUnavailableResponse({
      description:
        '`PROCESSING_WORKER_UNAVAILABLE`, `ASSET_STORAGE_UNAVAILABLE`. Nothing was stored and the session stays open; call it again.',
    }),
  );
}
