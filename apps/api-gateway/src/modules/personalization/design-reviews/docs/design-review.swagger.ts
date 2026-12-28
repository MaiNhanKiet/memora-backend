import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  DecideDesignReviewResponseDto,
  DesignReviewArScanResponseDto,
  StartDesignReviewResponseDto,
  DesignReviewDetailResponseDto,
  DesignReviewSummaryResponseDto,
} from '../dto/design-review.dto';

const AUTH = 'Requires Bearer auth and permission DESIGN_REVIEW.';

function common() {
  return [
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing DESIGN_REVIEW' }),
    ApiServiceUnavailableResponse({
      description:
        'Operations or Commerce is unavailable (COMMERCE_UNAVAILABLE)',
    }),
  ];
}

export function ApiListDesignReviewsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-020] List the design review queue',
      description: `${AUTH} Current ring item versions of FINGERPRINT / SOUNDWAVE items whose status is SUBMITTED, oldest submission first. Optional orderId filter. The system has one Store, so there is no Store filter.`,
    }),
    ...common(),
    ApiBadRequestResponse({ description: 'Invalid page, limit or orderId' }),
    ApiSuccessResponse({
      type: DesignReviewSummaryResponseDto,
      isArray: true,
      paginated: true,
      description: 'Review queue page',
    }),
  );
}

export function ApiGetDesignReviewDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-021] Read one design review',
      description: `${AUTH} Ids, the stored placement with its hash, the customer approval and the bound sources (id, type, status) and an optional preview ({ svgUrl, expiresInSeconds: 300, matchesCustomerApproval }): a presigned SVG of the engraving of this exact version, so the Manager can see what they approve without the owner-only artwork routes. preview is omitted when the version has no stored vector asset or the file is missing; matchesCustomerApproval is false when the stored placement hash differs from the customer approval hash. The object key is never returned. Sent with Cache-Control: private, no-store; the URL must not be cached or logged.`,
    }),
    ...common(),
    ApiBadRequestResponse({ description: 'INVALID_REVIEW_ID' }),
    ApiNotFoundResponse({
      description:
        'REVIEW_NOT_FOUND (unknown, superseded by a newer approval, or the version is no longer current)',
    }),
    ApiSuccessResponse({
      type: DesignReviewDetailResponseDto,
      description: 'Design review detail',
    }),
  );
}

export function ApiCheckDesignReviewArDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Manager: run the AR check of the design under review',
      description: `${AUTH} Measures again whether the AR scanner can read the placement under review when its AR result is missing, PENDING or stale (same rule as the customer's submit), then returns the design review detail with the new arCheck / arWarning. A result that is still fresh is returned as it is (no second run). The check never blocks: when the worker does not answer, arCheck.verdict is PENDING. Only for a version in SUBMITTED or IN_REVIEW. It does not change the decision rules (YEU / KHONG_QUET_DUOC still only warn). Sent with Cache-Control: private, no-store.`,
    }),
    ...common(),
    ApiBadRequestResponse({ description: 'INVALID_REVIEW_ID' }),
    ApiNotFoundResponse({ description: 'REVIEW_NOT_FOUND' }),
    ApiConflictResponse({
      description:
        'VERSION_STATUS_CONFLICT (the version is no longer SUBMITTED / IN_REVIEW), SOURCE_NOT_READY',
    }),
    ApiServiceUnavailableResponse({
      description:
        'AR_CHECK_DISABLED (the AR worker is off), COMMERCE_UNAVAILABLE',
    }),
    ApiSuccessResponse({
      type: DesignReviewDetailResponseDto,
      description: 'Design review detail after the check',
    }),
  );
}

export function ApiStartDesignReviewDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-022A] Start reviewing a design',
      description: `${AUTH} Moves the version SUBMITTED to IN_REVIEW. From then on the customer can no longer edit or withdraw it. Repeating the call on an IN_REVIEW version returns the current state.`,
    }),
    ...common(),
    ApiBadRequestResponse({
      description: 'Validation failed: INVALID_REVIEW_ID or INVALID_VERSION_ID',
    }),
    ApiNotFoundResponse({ description: 'REVIEW_NOT_FOUND' }),
    ApiConflictResponse({
      description:
        'VERSION_NOT_CURRENT (expectedRingItemVersionId differs or the version is not current) or VERSION_STATUS_CONFLICT (not SUBMITTED or IN_REVIEW)',
    }),
    ApiSuccessResponse({
      type: StartDesignReviewResponseDto,
      description: 'New version status',
    }),
  );
}

export function ApiDecideDesignReviewDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-022] Approve or request changes on a design',
      description: `${AUTH} APPROVE moves the version SUBMITTED or IN_REVIEW to MANAGER_APPROVED (a SUBMITTED version is started automatically). REQUEST_CHANGES (notes required, 1..1000 characters) moves it to CHANGES_REQUESTED. The decider is the signed-in user. Repeating the same decision on a version already in that status returns the current state without a second review row. Consent is not re-checked here: a consent cannot be revoked (PERSO-003 CONSENT_LOCKED) while a linked ring item's current version is SUBMITTED or MANAGER_APPROVED, so it cannot change between submission and this decision.`,
    }),
    ...common(),
    ApiBadRequestResponse({
      description:
        'Validation failed: INVALID_DECISION, NOTES_REQUIRED, INVALID_NOTES, INVALID_REVIEW_ID or INVALID_VERSION_ID',
    }),
    ApiNotFoundResponse({ description: 'REVIEW_NOT_FOUND' }),
    ApiConflictResponse({
      description:
        'VERSION_NOT_CURRENT (expectedRingItemVersionId differs or the version is not current) or VERSION_STATUS_CONFLICT (not SUBMITTED or IN_REVIEW)',
    }),
    ApiSuccessResponse({
      type: DecideDesignReviewResponseDto,
      description: 'New version status',
    }),
  );
}

export function ApiScanDesignReviewArDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Staff: AR scan test of the design under review',
      description: `${AUTH} Before production, photograph a sample engraving (or the artwork on screen) and send one frame (multipart \`frame\`, JPEG/PNG, at most 3 MB). The frame is matched with the same AR matcher against the artwork of the placement under review (the one the AR check measures). Read-only: nothing is stored, the frame included. Only for a version in SUBMITTED or IN_REVIEW. Sent with Cache-Control: private, no-store.`,
    }),
    ...common(),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      schema: {
        type: 'object',
        required: ['frame'],
        properties: { frame: { type: 'string', format: 'binary' } },
      },
    }),
    ApiBadRequestResponse({
      description:
        'INVALID_REVIEW_ID, AR_FRAME_INVALID, AR_FRAME_TOO_LARGE, AR_FRAME_UNREADABLE',
    }),
    ApiNotFoundResponse({ description: 'REVIEW_NOT_FOUND' }),
    ApiConflictResponse({
      description:
        'VERSION_STATUS_CONFLICT (the version is no longer SUBMITTED / IN_REVIEW), SOURCE_NOT_READY',
    }),
    ApiServiceUnavailableResponse({
      description:
        'AR_SCAN_UNAVAILABLE (the AR worker does not answer), COMMERCE_UNAVAILABLE',
    }),
    ApiSuccessResponse({
      type: DesignReviewArScanResponseDto,
      description: 'Scan result',
    }),
  );
}
