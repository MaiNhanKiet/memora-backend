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

export function ApiApproveRecaptureDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-041] Allow a fingerprint to be captured again',
      description:
        'Requires Bearer auth and permission DESIGN_REVIEW (Manager). The accepted source is discarded and its files are deleted; this cannot be undone. Store staff then open a capture session as usual. One new accepted sample uses up the permission.',
    }),
    ApiBearerAuth(),
    ApiBadRequestResponse({ description: 'Validation failed' }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing DESIGN_REVIEW' }),
    ApiNotFoundResponse({ description: 'SOURCE_NOT_FOUND' }),
    ApiConflictResponse({
      description: 'SOURCE_NOT_READY, CONSENT_NOT_ACCEPTED or DESIGN_LOCKED',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiListOrderSourcesForReviewDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-042] List the personalization sources of an order',
      description:
        'Requires Bearer auth and permission DESIGN_REVIEW (Manager). Same body as PERSO-011: ids, type, status, failure code and bound ring items. No images or files. Use it to find the sourceId of PERSO-041.',
    }),
    ApiBearerAuth(),
    ApiBadRequestResponse({ description: 'Validation failed' }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing DESIGN_REVIEW' }),
    ApiNotFoundResponse({ description: 'ORDER_NOT_FOUND' }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}
