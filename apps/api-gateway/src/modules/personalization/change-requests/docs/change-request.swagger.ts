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
import { ChangeRequestResponseDto } from '../dto/change-request.dto';

function common(permission: string) {
  return [
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: `Missing ${permission}` }),
    ApiServiceUnavailableResponse({
      description:
        'Operations or Commerce is unavailable (COMMERCE_UNAVAILABLE)',
    }),
  ];
}

const CUSTOMER_AUTH =
  'Requires Bearer auth and permission DESIGN_CHANGE_REQUEST_OWN.';
const MANAGER_AUTH =
  'Requires Bearer auth and permission DESIGN_CHANGE_APPROVE.';

export function ApiCreateChangeRequestDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-023] Ask to change a submitted design before Lock',
      description: `${CUSTOMER_AUTH} The order must belong to the caller and the ring item to the order. Allowed only while the current ring item version is SUBMITTED or MANAGER_APPROVED (in DRAFT, READY_FOR_REVIEW or CHANGES_REQUESTED the customer edits directly) and the order has no active production design lock. fromVersionId is the current version, read by the server. One SUBMITTED request per ring item. Applies to FINGERPRINT / SOUNDWAVE ring versions only (SUBMITTED / MANAGER_APPROVED); changing the configuration of an all-NONE (REVIEW_NOT_REQUIRED) order is a Commerce flow, not this API.`,
    }),
    ...common('DESIGN_CHANGE_REQUEST_OWN'),
    ApiBadRequestResponse({
      description:
        'Validation failed: INVALID_ORDER_ID, INVALID_RING_ITEM_ID, INVALID_REASON or INVALID_REQUESTED_CHANGES (must be a non-empty JSON object)',
    }),
    ApiNotFoundResponse({
      description:
        'ORDER_NOT_FOUND (missing or not yours) or RING_ITEM_NOT_FOUND',
    }),
    ApiConflictResponse({
      description:
        'CHANGE_REQUEST_NOT_ALLOWED (version is not SUBMITTED or MANAGER_APPROVED), ORDER_LOCKED (production design lock is active) or CHANGE_REQUEST_ALREADY_SUBMITTED (a SUBMITTED request already exists for this ring item)',
    }),
    ApiSuccessResponse({
      type: ChangeRequestResponseDto,
      description: 'Created change request (status SUBMITTED)',
      status: 201,
    }),
  );
}

export function ApiListChangeRequestsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-024] List design change requests',
      description: `${MANAGER_AUTH} Filter by status (default SUBMITTED) and optional orderId. SUBMITTED is oldest first; APPLIED and REJECTED are most recently decided first. The system has one Store, so there is no Store filter.`,
    }),
    ...common('DESIGN_CHANGE_APPROVE'),
    ApiBadRequestResponse({
      description: 'Invalid page, limit, status or orderId',
    }),
    ApiSuccessResponse({
      type: ChangeRequestResponseDto,
      isArray: true,
      paginated: true,
      description: 'Change request page',
    }),
  );
}

export function ApiDecideChangeRequestDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-025] Approve or reject a design change request',
      description: `${MANAGER_AUTH} APPROVE creates the next ring item version in Commerce from fromVersionId (the base becomes SUPERSEDED) and marks the request APPLIED with createdVersionId. REJECT (note required, 1..1000 characters) marks it REJECTED. Only SUBMITTED requests can be decided. Repeating the same decision returns the stored request; the opposite decision is 409. The decider is the signed-in user. APPROVE only opens a new DRAFT version from the current one; it does not apply any payload: the customer then makes the requested change through PERSO-016 (and Commerce flows for configuration). The active Design Lock is re-checked at approval time; a Lock created concurrently after that check is a known, accepted race.`,
    }),
    ...common('DESIGN_CHANGE_APPROVE'),
    ApiBadRequestResponse({
      description:
        'Validation failed: INVALID_CHANGE_REQUEST_ID, INVALID_DECISION, NOTES_REQUIRED (REJECT without a note) or INVALID_NOTES',
    }),
    ApiNotFoundResponse({ description: 'CHANGE_REQUEST_NOT_FOUND' }),
    ApiConflictResponse({
      description:
        'CHANGE_REQUEST_ALREADY_DECIDED (a different decision was already made) or CHANGE_REQUEST_STALE (fromVersionId is no longer the current version; the request can only be rejected) or ORDER_LOCKED (APPROVE after the order got an active design lock; the request can only be rejected)',
    }),
    ApiSuccessResponse({
      type: ChangeRequestResponseDto,
      description: 'The decided change request',
    }),
  );
}
