import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiExtraModels,
  getSchemaPath,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  CancelledClaimDto,
  ClaimEligibilityDto,
  ClaimEvidenceReceiptDto,
  DecidedClaimDto,
  DecideClaimDto,
  InitiatedClaimEvidenceUploadDto,
  ClaimQueueItemDto,
  ClaimSummaryDto,
  OwnClaimDetailsDto,
  SubmittedClaimDto,
  TriagedClaimDto,
} from '../dto/claims.dto';
import { RecordClaimDecisionDto } from '../dto/claim-resolution.dto';

function claimDocs(
  summary: string,
  type: Type<unknown>,
  status = 200,
  options: {
    resource?: boolean;
    conflict?: string;
    paginated?: boolean;
    /** Customer-side route: also open to a verified guest (`X-Guest-Access`), like ORDER-001. */
    guest?: boolean;
    description?: string;
  } = {},
) {
  return applyDecorators(
    options.guest ? ApiAllowGuest({ verified: true }) : ApiBearerAuth(),
    ApiOperation({ summary, description: options.description }),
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
            description: options.conflict,
          }),
        ]
      : []),
    ApiServiceUnavailableResponse({
      description: 'A required service is unavailable',
    }),
  );
}

const SUBMIT_CONFLICT =
  'ORDER_NOT_HANDED_OVER: the order is not COMPLETED or has no completed full-order handover proof. ' +
  'OPEN_CLAIM_EXISTS:<claimId>: the ring already has an open claim; the message carries that claim id after the colon. ' +
  'REQUEST_ID_IN_USE: the requestId was used for a different claim';
const SUBMIT_DESCRIPTION =
  'Any completed full-order handover proof is accepted (store pickup today; delivery when it exists). ' +
  'Expired warranty or return windows do not block the claim; the response carries an eligibility preview. ' +
  'The claim moves straight to DECISION_PENDING (automatic triage) with a system suggestion in its timeline; ' +
  'claimType stays the type the customer asked for. Resending the same requestId and body returns the first result.';

export const ApiSubmitOwnClaim = () =>
  claimDocs(
    '[AFTER-001] Submit a claim for a handed-over ring',
    SubmittedClaimDto,
    201,
    {
      resource: true,
      conflict: SUBMIT_CONFLICT,
      guest: true,
      description: SUBMIT_DESCRIPTION,
    },
  );
export const ApiSubmitClaimOnBehalf = () =>
  claimDocs(
    '[AFTER-020] Store staff submit a claim on behalf of the order owner',
    SubmittedClaimDto,
    201,
    {
      resource: true,
      conflict: SUBMIT_CONFLICT,
      description:
        SUBMIT_DESCRIPTION +
        ' The requester is the order owner from Commerce, never from the request. ' +
        'customerVerificationNote is required and stored in the creation event. Needs CLAIM_CREATE_ON_BEHALF.',
    },
  );
export const ApiListOwnClaims = () =>
  claimDocs(
    '[AFTER-002] List claims submitted by the signed-in customer or verified guest',
    ClaimSummaryDto,
    200,
    { paginated: true, guest: true },
  );
export const ApiGetOwnClaim = () =>
  claimDocs(
    '[AFTER-003] Read an owned claim, public timeline and evidence',
    OwnClaimDetailsDto,
    200,
    {
      resource: true,
      guest: true,
      description:
        'Photo evidence is returned as presigned GET URLs valid 300 seconds, never as object keys. ' +
        'evidenceRevision counts the evidence additions. The response is not cacheable (Cache-Control: no-store).',
    },
  );
export const ApiAddOwnClaimEvidence = () =>
  claimDocs(
    '[AFTER-004] Add text and photo evidence to an owned claim',
    ClaimEvidenceReceiptDto,
    201,
    {
      resource: true,
      guest: true,
      conflict:
        'CLAIM_NOT_OPEN: the claim is CLOSED, REJECTED or CANCELLED. ' +
        'UPLOAD_MISSING: an upload id has no file in storage yet. ' +
        'REQUEST_ID_IN_USE: the requestId was used for different evidence',
      description:
        'Send evidenceNote, uploadIds (at most 5, from AFTER-021) or both. Each upload must belong to this claim and exist in storage; ' +
        'a wrong file type or size answers 400 (UPLOAD_INVALID). Returns the new evidenceRevision.',
    },
  );
export const ApiInitiateClaimEvidenceUpload = () =>
  claimDocs(
    '[AFTER-021] Start a photo evidence upload for an owned claim',
    InitiatedClaimEvidenceUploadDto,
    201,
    {
      resource: true,
      guest: true,
      conflict: 'CLAIM_NOT_OPEN: the claim is CLOSED, REJECTED or CANCELLED',
      description:
        'Returns a presigned PUT URL valid 300 seconds for image/jpeg, image/png or image/webp up to 10 MB. ' +
        'The PUT must send exactly the returned headers and byteSize. The object key is built by the server. ' +
        'The response is not cacheable (Cache-Control: no-store).',
    },
  );
export const ApiCancelOwnClaim = () =>
  claimDocs(
    '[AFTER-019] Cancel an owned claim before the Manager decides',
    CancelledClaimDto,
    200,
    {
      resource: true,
      guest: true,
      conflict:
        'CLAIM_NOT_CANCELLABLE: the claim is past SUBMITTED/TRIAGE_PENDING/DECISION_PENDING, ' +
        'or the Store already holds the ring. REQUEST_ID_IN_USE: the requestId was used for another action',
      description:
        'Cancelling an already CANCELLED claim returns the same result.',
    },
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
    '[AFTER-007] Record an optional claim type suggestion',
    TriagedClaimDto,
    200,
    {
      resource: true,
      conflict:
        'INVALID_CLAIM_TRANSITION: the claim is past DECISION_PENDING or its original handover does not match. ' +
        'EVIDENCE_CHANGED: the customer added evidence after expectedEvidenceRevision was read',
      description:
        'Optional. Needs CLAIM_INTAKE or CLAIM_DECIDE. A claim in DECISION_PENDING only gets a suggestion event (status unchanged); ' +
        'a legacy SUBMITTED or TRIAGE_PENDING claim also moves to DECISION_PENDING.',
    },
  );
export const ApiDecideClaim = () =>
  applyDecorators(
    claimDocs('[AFTER-008] Manager decision on a claim', DecidedClaimDto, 200, {
      resource: true,
      conflict:
        'INVALID_CLAIM_TRANSITION: the claim is not in TRIAGE_PENDING, DECISION_PENDING or INSPECTION_REQUIRED (NEED_MORE_INFO accepts only REJECT). ' +
        'EVIDENCE_CHANGED: evidenceRevision differs from expectedEvidenceRevision. ' +
        'WARRANTY_EXPIRED: warranty was not valid when the claim was submitted. ' +
        'RETURN_WINDOW_CLOSED: more than 7 days after handover at submission and no policyBasis. ' +
        'REQUEST_ID_IN_USE: the requestId belongs to another decision',
      description:
        'Needs CLAIM_DECIDE. REQUEST_INFO to NEED_MORE_INFO, REQUIRE_INSPECTION to INSPECTION_REQUIRED, WARRANTY/MAINTENANCE/RETURN to ' +
        'RESOLUTION_IN_PROGRESS (claimType becomes the decision), REJECT to REJECTED (terminal). Repeating a requestId returns the first result.',
    }),
    ApiExtraModels(DecideClaimDto, RecordClaimDecisionDto),
    ApiBody({
      schema: {
        oneOf: [
          { $ref: getSchemaPath(DecideClaimDto) },
          { $ref: getSchemaPath(RecordClaimDecisionDto) },
        ],
      },
    }),
  );

export const ApiGetClaimEligibility = () =>
  claimDocs(
    '[AFTER-014] Warranty, return window and maintenance plan of an owned claim',
    ClaimEligibilityDto,
    200,
    {
      resource: true,
      guest: true,
      description:
        'Every window is measured at the moment the claim was submitted. plan is null when the ring has no maintenance plan.',
    },
  );
export const ApiGetAdminClaimEligibility = () =>
  claimDocs(
    '[AFTER-022] Manager reads the eligibility of any claim',
    ClaimEligibilityDto,
    200,
    {
      resource: true,
      description: 'Needs CLAIM_DECIDE. Same response as AFTER-014.',
    },
  );
