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
      summary:
        '[PERSO-042] Staff read of the personalization sources bound to an order',
      description:
        'Requires Bearer auth and permission DESIGN_REVIEW. Read-only staff view of the personalization sources bound to the ring items of the order. Each item returns sourceId, sourceType, status, failureCode (null unless processing failed), acceptedAt (null until accepted), ringItemIds (the ring items bound to the source) and bindingMode (null while the source has no active binding). The body has the same shape as the customer route PERSO-011. It returns no images or files and changes nothing. This is not the Manager design review queue (PERSO-020, not built yet). Use it to find the sourceId needed by PERSO-041.',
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
