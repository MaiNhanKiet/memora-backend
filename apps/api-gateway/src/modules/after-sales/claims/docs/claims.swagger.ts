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
  AuthorizedClaimRefundDto,
  CancelledClaimDto,
  ClaimHandbackSessionDto,
  OwnClaimHandbackSessionDto,
  ClosedClaimDto,
  RecordedClaimQcDto,
  ClaimEligibilityDto,
  ClaimEvidenceReceiptDto,
  DecidedClaimDto,
  DecideClaimDto,
  InitiatedClaimEvidenceUploadDto,
  ClaimQueueItemDto,
  ClaimSummaryDto,
  ClaimTimelineDto,
  OwnClaimDetailsDto,
  RecordedClaimCustodyEventDto,
  RecordClaimIntakeDto,
  RecordClaimCustodyEventDto,
  RecordedClaimIntakeDto,
  StartedClaimRepairDto,
  SubmittedClaimDto,
  TriagedClaimDto,
} from '../dto/claims.dto';
import {
  ClaimCustodyDto,
  ClaimIntakeDto,
  RecordClaimDecisionDto,
} from '../dto/claim-resolution.dto';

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
        'RESOLUTION_IN_PROGRESS (claimType becomes the decision; RETURN is stored as RETURN_APPROVED before intake), REJECT to REJECTED (terminal). Repeating a requestId returns the first result.',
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

export const ApiInitiateStaffClaimEvidenceUpload = () =>
  claimDocs(
    '[AFTER-006] Start a photo upload for ring intake (staff)',
    InitiatedClaimEvidenceUploadDto,
    201,
    {
      resource: true,
      conflict: 'CLAIM_NOT_OPEN: the claim is CLOSED, REJECTED or CANCELLED',
      description:
        'Needs CLAIM_INTAKE. Same upload rules and object key scheme as AFTER-021 (presigned PUT valid 300 seconds, image/jpeg, image/png or image/webp up to 10 MB), ' +
        'but for any claim, not only an owned one. The upload ids go to the intake route. The response is not cacheable (Cache-Control: no-store).',
    },
  );
export const ApiRecordClaimIntake = () =>
  applyDecorators(
    claimDocs(
      '[AFTER-006] Receive the ring at the Store and record its condition',
      RecordedClaimIntakeDto,
      201,
      {
        resource: true,
        conflict:
          'CLAIM_NOT_READY_FOR_INTAKE: the claim is not INSPECTION_REQUIRED, or RESOLUTION_IN_PROGRESS as WARRANTY or RETURN. ' +
          'ALREADY_IN_CUSTODY: the Store or a jeweler already holds the ring. ' +
          'UPLOAD_MISSING: an upload id has no file in storage yet. ' +
          'REQUEST_ID_IN_USE: the requestId was used for another action',
        description:
          'Needs CLAIM_INTAKE. The receiver is the signed-in staff member. Needs 1 to 5 uploaded photos (400 UPLOAD_INVALID for a wrong file type or size), conditionNote and identityCheckNote. ' +
          'Writes a custody event CUSTOMER to STORE: RETURN_RECEIVED for a RETURN claim, INTAKE_RECEIVED otherwise. Repeating a requestId returns the first result.',
      },
    ),
    ApiExtraModels(RecordClaimIntakeDto, ClaimIntakeDto),
    ApiBody({
      schema: {
        oneOf: [
          { $ref: getSchemaPath(RecordClaimIntakeDto) },
          { $ref: getSchemaPath(ClaimIntakeDto) },
        ],
      },
    }),
  );
export const ApiRecordClaimCustodyEvent = () =>
  applyDecorators(
    claimDocs(
      '[AFTER-009] Record the ring moving between the Store and a jeweler',
      RecordedClaimCustodyEventDto,
      201,
      {
        resource: true,
        conflict:
          'NOT_IN_CUSTODY: the ring is still with the customer. ' +
          'INVALID_CUSTODY_TRANSFER: not STORE to JEWELER or JEWELER to STORE, or the Work Order is not an open Work Order of this claim assigned to that jeweler. ' +
          'CLAIM_NOT_OPEN: the claim is CLOSED, REJECTED or CANCELLED. ' +
          'REQUEST_ID_IN_USE: the requestId was used for another action',
        description:
          'Needs CLAIM_INTAKE. The current holder comes from the latest custody event. JEWELER needs toHolderUserId (the jeweler assigned to the Work Order) and workOrderId. ' +
          'Events are append-only. Repeating a requestId returns the first result.',
      },
    ),
    ApiExtraModels(RecordClaimCustodyEventDto, ClaimCustodyDto),
    ApiBody({
      schema: {
        oneOf: [
          { $ref: getSchemaPath(RecordClaimCustodyEventDto) },
          { $ref: getSchemaPath(ClaimCustodyDto) },
        ],
      },
    }),
  );
export const ApiStartClaimRepair = () =>
  claimDocs(
    '[AFTER-010] Open a repair Work Order for a warranty claim',
    StartedClaimRepairDto,
    201,
    {
      resource: true,
      conflict:
        'CLAIM_NOT_READY_FOR_REPAIR: the claim is not a RESOLUTION_IN_PROGRESS WARRANTY claim, or the Store does not hold the ring. ' +
        'OPEN_CLAIM_WORK_ORDER_EXISTS: the claim already has an unfinished repair. ' +
        'ORIGINAL_PACKAGE_MISSING: the ring has no successful original production or package. ' +
        'REQUEST_ID_IN_USE: the requestId was used for another action. ' +
        'A route that does not belong to the ring template or is not ACTIVE answers 409 like PRODU-012',
      description:
        'Needs CLAIM_DECIDE. Creates an AFTER_SALES production attempt (parent: the latest successful attempt of the ring) and a Work Order on the original Production Package. ' +
        'No Commerce material allocation and no order status change. Assign a jeweler with PRODU-016; the jeweler then uses the normal start, step and complete routes.',
    },
  );
export const ApiGetClaimTimeline = () =>
  claimDocs(
    '[AFTER-013] Full claim history for the Portal',
    ClaimTimelineDto,
    200,
    {
      resource: true,
      description:
        'Needs CLAIM_INTAKE or CLAIM_DECIDE. Claim events, custody events, claim Work Orders with attempts, after-sales QC results and handover records, each sorted by time (oldest first). ' +
        'Photos are presigned GET URLs valid 300 seconds, never object keys. The response is not cacheable (Cache-Control: no-store).',
    },
  );

export const ApiAuthorizeClaimRefund = () =>
  claimDocs(
    '[AFTER-023] Authorize the refund of a returned ring',
    AuthorizedClaimRefundDto,
    200,
    {
      resource: true,
      conflict:
        'RETURN_NOT_RECEIVED: the ring was not received after the RETURN_APPROVED decision. ' +
        'INVALID_CLAIM_TRANSITION: not a RESOLUTION_IN_PROGRESS RETURN claim, or the refund is already authorized. ' +
        'REQUEST_ID_IN_USE: the requestId was used for another action',
      description:
        'Needs CLAIM_DECIDE. Sets processingStatus REFUND_AUTHORIZED, which lets Commerce ORDER-023 create the refund request. ' +
        'Uses the same approval and receipt rule as the refund receipt contract. Repeating a requestId returns the first result.',
    },
  );
export const ApiRecordClaimQc = () =>
  claimDocs(
    '[AFTER-011] Manager QC of a repaired ring',
    RecordedClaimQcDto,
    201,
    {
      resource: true,
      conflict:
        'REPAIR_NOT_COMPLETED: the repair Work Order is not completed and awaiting QC. ' +
        'QC_NOT_INDEPENDENT: the reviewer was assigned to, or worked on, the repair. ' +
        'INVALID_CLAIM_TRANSITION: not a RESOLUTION_IN_PROGRESS WARRANTY claim. ' +
        'UPLOAD_MISSING: an upload id has no file in storage yet. ' +
        'REQUEST_ID_IN_USE: the requestId was used for another action',
      description:
        'Needs FINAL_QC. PASS (every checklist mark true) completes the attempt and moves the claim to READY_FOR_RETURN. ' +
        'FAIL needs notes, at least one photo and disposition REWORK (REMAKE and SCRAP answer 400): the repair Work Order returns to IN_PROGRESS with its last step pending, ' +
        'so the jeweler redoes it and completes again, then QC runs again. No Commerce call.',
    },
  );
export const ApiCreateClaimHandbackSession = () =>
  claimDocs(
    '[AFTER-024] Create the QR session to hand the repaired ring back at the Store',
    ClaimHandbackSessionDto,
    201,
    {
      resource: true,
      conflict:
        'CLAIM_NOT_READY_FOR_RETURN: the claim is not READY_FOR_RETURN or the Store does not hold the ring. ' +
        'REQUEST_ID_IN_USE: the requestId was used for another action',
      description:
        'Needs PICKUP_HANDOVER. The customer who owns the claim reads the QR with FULFI-002 (GET /fulfillment/handover-sessions/:sessionId); ' +
        'the verify and complete routes (FULFI-003 and FULFI-004, ringItemIds = the claim ring) handle this session type. ' +
        'Completing creates a RING_ITEM handover record, a RETURNED_TO_CUSTOMER custody event, and never touches the sales order. ' +
        'An active session of the claim is returned again.',
    },
  );
export const ApiCloseClaim = () =>
  claimDocs('[AFTER-012] Close a claim', ClosedClaimDto, 200, {
    resource: true,
    conflict:
      'CLAIM_OBLIGATIONS_PENDING:<ITEM>,<ITEM>: what is still missing. WARRANTY: QC_PASS (latest after-sales QC is PASS), HANDBACK_RECORD, RING_RETURNED_TO_CUSTOMER. ' +
      'RETURN: REFUND_AUTHORIZATION. ' +
      'INVALID_CLAIM_TRANSITION: not a RESOLUTION_IN_PROGRESS or READY_FOR_RETURN WARRANTY or RETURN claim. ' +
      'CLAIM_NOT_OPEN: the claim is already closed. REQUEST_ID_IN_USE: the requestId was used for another action',
    description:
      'Needs CLAIM_DECIDE. A RETURN claim needs refundTransactionRef (400 otherwise); the refund itself is matched manually. ' +
      'Close a RETURN claim after Commerce created the refund request: Commerce no longer accepts one once the claim is CLOSED. ' +
      'Plan usage is not deducted in this phase. Repeating a requestId returns the first result.',
  });

export const ApiGetOwnClaimHandbackSession = () =>
  claimDocs(
    '[AFTER-025] Read the QR session to take the repaired ring back',
    OwnClaimHandbackSessionDto,
    200,
    {
      resource: true,
      guest: true,
      description:
        'Returns the active AFTER_SALES_RETURN session of an owned claim (same data as FULFI-002 for a claim session). ' +
        '404 when the caller is not the claim requester or the claim has no active session. The response is not cacheable (Cache-Control: no-store).',
    },
  );
