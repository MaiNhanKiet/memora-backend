import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  DesignTransitionResponseDto,
  PlacementResponseDto,
  ValidatePlacementResponseDto,
} from '../dto/placement.dto';

const AUTH = 'Requires Bearer auth and permission DESIGN_SUBMIT_OWN.';

function common(conflict: string) {
  return [
    ApiBearerAuth(),
    ApiBadRequestResponse({
      description:
        'Validation failed, or SOUNDWAVE_TRANSFORM_NOT_ALLOWED / INVALID_PLACEMENT_INPUT',
    }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing DESIGN_SUBMIT_OWN' }),
    ApiNotFoundResponse({
      description:
        'ORDER_NOT_FOUND (missing or not yours) or RING_ITEM_NOT_FOUND',
    }),
    ApiConflictResponse({ description: conflict }),
    ApiServiceUnavailableResponse({
      description:
        'Operations or Commerce is unavailable (COMMERCE_UNAVAILABLE)',
    }),
  ];
}

const PLACEMENT_CONFLICTS =
  'PLACEMENT_NOT_APPLICABLE, VERSION_NOT_EDITABLE, SOURCE_NOT_READY or ENGRAVING_SPEC_MISSING';

export function ApiGetPlacementDocs() {
  return applyDecorators(
    ApiOperation({
      summary:
        '[PERSO-015] Read the placement and its constraints of a ring item',
      description: `${AUTH} Returns the template constraints (surfaces, size and rotation limits, default placement), the current placement if one was saved, and whether the current version is editable. Works for every version status. When a placement is stored, preview (PV-01) carries a signed SVG URL (svgUrl, expiresInSeconds, ringItemVersionId, placementHash) of that exact version, visible only to the order owner. If the consent was revoked or has no active binding, or the file is missing, the placement is still returned without preview and previewUnavailableReason is CONSENT_REVOKED or PREVIEW_NOT_READY. The URL is short-lived: read again to refresh it, never cache it.`,
    }),
    ...common(PLACEMENT_CONFLICTS),
    ApiSuccessResponse({
      type: PlacementResponseDto,
      description: 'Placement view',
    }),
  );
}

export function ApiValidatePlacementDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-017] Check a placement without saving it',
      description: `${AUTH} Dry run: nothing is stored and the worker is never called. SOUNDWAVE accepts the same optional segmentStartMs and waveStyle as PERSO-016 and reports SEGMENT_OUT_OF_RANGE or INVALID_WAVECODE_STYLE as violations. A placement that breaks the constraints still answers 200 with valid false and the list of violations; placementHash is returned only when valid.`,
    }),
    ...common(PLACEMENT_CONFLICTS),
    ApiSuccessResponse({
      type: ValidatePlacementResponseDto,
      description: 'Validation result',
    }),
  );
}

export function ApiSavePlacementDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-016] Save the placement of a ring item',
      description: `${AUTH} Saves (replaces) the single placement of the current version. Allowed while the version is DRAFT, CHANGES_REQUESTED or READY_FOR_REVIEW. READY_FOR_REVIEW moves the version back to DRAFT first. CHANGES_REQUESTED (Manager asked for changes) keeps the old version as history and creates a new version N+1 (DRAFT, current) that the placement is saved on; read ringItemVersionId in the response to follow it. Optional expectedVersionId guards against editing a stale version. SOUNDWAVE "Try": a segment or wave style other than the source default renders the ring wavecode (counted, at most 20 per ring item version); saving the segment and style already stored reuses that render (not counted); after each save the earlier renders of the version are deleted by the server (the client deletes nothing). SOUNDWAVE: segment, wave style and artwork are per ring item version, so two rings of a SHARED order share one audio file but each has its own placement. The body carries only segmentStartMs and waveStyle, both optional (defaults: the segment and the accepted/current style of the source). A ring whose segment or style differs from the source gets its own wavecode rendered by the processing worker (can take several seconds); the source-level style lock (WAVECODE_STYLE_LOCKED) does not apply here. If the save on a CHANGES_REQUESTED version creates DRAFT N+1 and the wavecode render then fails, the empty DRAFT remains; saving again repairs it. The response carries preview and previewUnavailableReason as in PERSO-015. Two tabs saving the same DRAFT: the last write wins (the customer's own draft); expectedVersionId protects against version changes, not against concurrent saves of the same draft.`,
    }),
    ...common(
      `${PLACEMENT_CONFLICTS}, VERSION_STATUS_CONFLICT, VERSION_NOT_CURRENT (expectedVersionId is not the current version, or the version changed while saving), CONSENT_NOT_ACCEPTED (consent revoked or not accepted), RING_WAVECODE_FAILED (the worker rejected the ring segment) or RING_WAVECODE_RENDER_LIMIT_REACHED (SOUNDWAVE: 20 ring renders of this ring item version were used; saving the segment and style already stored, or the default segment, still works). PROCESSING_WORKER_UNAVAILABLE (503) when the ring wavecode must be rendered and the worker is down`,
    ),
    ApiResponse({
      status: 422,
      description:
        'PLACEMENT_INVALID: the placement breaks the template constraints, or a SOUNDWAVE ring has SEGMENT_OUT_OF_RANGE / INVALID_WAVECODE_STYLE. The violation codes are in details[0].messages.',
    }),
    ApiSuccessResponse({
      type: PlacementResponseDto,
      description: 'Saved placement view',
    }),
  );
}

export function ApiApproveDesignDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-018] Customer approves the design',
      description: `${AUTH} Records the approval of the stored placement (placementHash must match) and moves the version DRAFT to READY_FOR_REVIEW. Needs the artwork or wavecode style to be accepted first. Idempotent for the same approval.`,
    }),
    ...common(
      'PLACEMENT_NOT_FOUND, PLACEMENT_CHANGED, ARTWORK_NOT_ACCEPTED, VERSION_NOT_CURRENT, VERSION_NOT_EDITABLE, VERSION_STATUS_CONFLICT or CONSENT_NOT_ACCEPTED (consent revoked or not accepted)',
    ),
    ApiSuccessResponse({
      type: DesignTransitionResponseDto,
      description: 'New version status',
    }),
  );
}

export function ApiSubmitDesignDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-019] Submit the approved design for review',
      description: `${AUTH} Moves the version READY_FOR_REVIEW to SUBMITTED. Needs a customer approval of the stored placement (APPROVAL_REQUIRED otherwise). Idempotent when already SUBMITTED.`,
    }),
    ...common(
      'APPROVAL_REQUIRED, VERSION_NOT_CURRENT, VERSION_NOT_EDITABLE, VERSION_STATUS_CONFLICT, CONSENT_NOT_ACCEPTED (consent revoked or not accepted) or PLACEMENT_CHANGED:<currentHash> (expectedPlacementHash differs from the stored placement)',
    ),
    ApiSuccessResponse({
      type: DesignTransitionResponseDto,
      description: 'New version status',
    }),
  );
}
