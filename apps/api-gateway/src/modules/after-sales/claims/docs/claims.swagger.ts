import { applyDecorators, type Type } from '@nestjs/common';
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
import {
  ClaimEvidenceReceiptDto,
  ClaimQueueItemDto,
  ClaimSummaryDto,
  OwnClaimDetailsDto,
  SubmittedClaimDto,
  TriagedClaimDto,
} from '../dto/claims.dto';

function claimDocs(
  summary: string,
  type: Type<unknown>,
  status = 200,
  options: { resource?: boolean; conflict?: boolean; paginated?: boolean } = {},
) {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({ summary }),
    ApiSuccessResponse({
      type,
      status,
      paginated: options.paginated,
      isArray: options.paginated,
    }),
    ApiBadRequestResponse({ description: 'Invalid claim request' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Claim permission is required' }),
    ...(options.resource
      ? [ApiNotFoundResponse({ description: 'Resource not found in scope' })]
      : []),
    ...(options.conflict
      ? [
          ApiConflictResponse({
            description:
              'The claim or original order cannot accept this action',
          }),
        ]
      : []),
    ApiServiceUnavailableResponse({
      description: 'A required service is unavailable',
    }),
  );
}

export const ApiSubmitOwnClaim = () =>
  claimDocs(
    '[AFTER-001] Submit a claim for a handed-over ring',
    SubmittedClaimDto,
    201,
    { resource: true, conflict: true },
  );
export const ApiListOwnClaims = () =>
  claimDocs(
    '[AFTER-002] List claims submitted by the signed-in customer',
    ClaimSummaryDto,
    200,
    { paginated: true },
  );
export const ApiGetOwnClaim = () =>
  claimDocs(
    '[AFTER-003] Read an owned claim, public timeline and evidence',
    OwnClaimDetailsDto,
    200,
    { resource: true },
  );
export const ApiAddOwnClaimEvidence = () =>
  claimDocs(
    '[AFTER-004] Add text evidence to an owned claim',
    ClaimEvidenceReceiptDto,
    201,
    { resource: true, conflict: true },
  );
export const ApiListClaimQueue = () =>
  claimDocs(
    '[AFTER-005] List claims for first triage',
    ClaimQueueItemDto,
    200,
    { paginated: true },
  );
export const ApiTriageClaim = () =>
  claimDocs(
    '[AFTER-007] Record a preliminary claim classification',
    TriagedClaimDto,
    200,
    { resource: true, conflict: true },
  );
