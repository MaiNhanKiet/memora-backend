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
import { ApiAllowGuest } from '../../../../common/docs/api-allow-guest';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  AuthorizedClaimRefundDto,
  CancelledClaimDto,
  ClaimHandbackSessionDto,
  OwnClaimHandbackSessionDto,
  StaffClaimHandbackSessionDto,
  ClosedClaimDto,
  ClaimEligibilityDto,
  ClaimEvidenceReceiptDto,
  InitiatedClaimEvidenceUploadDto,
  ClaimQueueItemDto,
  ClaimSummaryDto,
  ClaimTimelineDto,
  ClaimWorkOrderOptionsDto,
  OwnClaimDetailsDto,
  StartedClaimRepairDto,
  SubmittedClaimDto,
  TriagedClaimDto,
} from '../dto/claims.dto';
import {
  ClaimCustodyReceiptDto,
  RecordedClaimCustodyEventDto,
  RecordedClaimDecisionDto,
} from '../dto/claim-resolution.dto';

export function claimDocs(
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
  claimDocs(
    '[AFTER-008] Manager decision on a claim',
    RecordedClaimDecisionDto,
    200,
    {
      resource: true,
      conflict:
        'The claim is outside manager decision, or expectedDecisionVersion is stale, or CLAIM_EVIDENCE_CHANGED:<currentRevision> (the customer added evidence after expectedEvidenceRevision was read), or the decision rule failed: ' +
        'warranty not valid when the claim was submitted (APPROVE_WARRANTY); a return after the 7 day window needs an approved warranty resolution with Store custody (APPROVE_RETURN); ' +
        'NEED_MORE_INFO accepts only REJECT until the customer adds evidence; CONFIRM_PROPOSAL needs a legacy pending proposal; ' +
        'REJECT needs the service quote, any pending refund and jeweler custody resolved first; ' +
        'MAINTENANCE_PLAN_QUOTA_EXHAUSTED: the plan has no use left in the cycle of the claim submission date, approved and closed plan claims both count (APPROVE_PLAN_MAINTENANCE); ' +
        'FINAL_QC_ENGRAVING_REMAKE_ONLY: the latest claim QC failed with checklist.engraving=false, so only APPROVE_REMAKE can fix it (APPROVE_REWORK, also via CONFIRM_PROPOSAL); ' +
        'a requestId already used for another decision',
      description:
        'Needs CLAIM_DECIDE. Decisions: REQUEST_MORE_INFO (claim becomes NEED_MORE_INFO until the customer adds evidence), REQUEST_INSPECTION, ' +
        'APPROVE_WARRANTY, APPROVE_PLAN_MAINTENANCE, APPROVE_PAID_MAINTENANCE (serviceCode STANDARD_POLISHING, RESIZE with requestedSize, STONE_SETTING_REPAIR, or a custom code with amount), ' +
        'APPROVE_RETURN (recorded as RETURN_APPROVED before the ring is received), APPROVE_SERVICE_REFUND (needs refundTransactionId), APPROVE_REWORK (needs a failed claim QC; not when that QC failed the engraving), APPROVE_REMAKE (needs certifiedStoneDecisions), APPROVE_SCRAP, ' +
        'REJECT (terminal) and CONFIRM_PROPOSAL. One manager decides: every decision takes effect immediately (no second manager). CONFIRM_PROPOSAL only closes a proposal recorded before this rule; any manager, the proposer included, may confirm it, and a new decision supersedes it. ' +
        'reason is always required. Send the decisionVersion of the last response as expectedDecisionVersion (0 for the first) and the evidenceRevision of the claim detail as expectedEvidenceRevision (required for every decision). Repeating a requestId returns the first result.',
    },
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
        'Needs CLAIM_INTAKE. Same upload rules and object key scheme as AFTER-021 (presigned PUT valid 300 seconds, image/jpeg, image/png or image/webp up to 10 MB; application/pdf is also accepted for replacement consent), ' +
        'but for any claim, not only an owned one. PUT the file to uploadUrl with uploadHeaders, then send the upload ids in the intake body. The response is not cacheable (Cache-Control: no-store).',
    },
  );
export const ApiRecordClaimIntake = () =>
  claimDocs(
    '[AFTER-006] Receive the ring at the Store and record its condition',
    ClaimCustodyReceiptDto,
    201,
    {
      resource: true,
      conflict:
        'The purpose does not match the claim state (INSPECTION needs INSPECTION_REQUIRED, SERVICE needs an approved service, RETURN needs an approved return waiting for intake, STONE_CONSENT needs the current Store inspection), ' +
        'the Store or a jeweler already holds the ring, the ring or its certificate number does not match the sold ring, ' +
        'UPLOAD_MISSING: an upload id has no file in storage yet, or a requestId already used for another action',
      description:
        'Needs CLAIM_INTAKE. The receiver is the signed-in staff member. JSON body only: upload the photos first with AFTER-006 evidence/uploads and send 1 to 5 uploadIds (400 for a missing or duplicate id, 400 UPLOAD_INVALID for a wrong file type or size). ' +
        'purpose INSPECTION, SERVICE or RETURN writes a custody event CUSTOMER to STORE (RETURN_RECEIVED for RETURN, evidence is the first upload, only after APPROVE_RETURN); ' +
        'RETURN then waits for the manager refund authorization (AFTER-023). STONE_CONSENT records the customer consent (inspectionEventId, replacementGemstoneId, replacementCertificateNumber); the response evidenceId is the consentEvidenceId for APPROVE_REMAKE. Repeating a requestId returns the first result.',
    },
  );
export const ApiRecordClaimCustodyEvent = () =>
  claimDocs(
    '[AFTER-009] Record the ring moving between the Store and a jeweler',
    RecordedClaimCustodyEventDto,
    201,
    {
      resource: true,
      conflict:
        'Claim custody changed (expectedCustodyEventId is not the latest custody event), the transition is not allowed, ' +
        'the recipient has no active work order of this claim, WORK_ORDER_CHANGED:<id> when expectedWorkOrderId differs from the work order TO_JEWELER would pick, or a requestId already used for another action',
      description:
        'Needs CLAIM_INTAKE. TO_JEWELER (needs holderId, the jeweler holding an active claim work order), TO_STORE, or RETAIN_RETURN (after refund authorization). ' +
        'expectedCustodyEventId must be the latest custody event. Events are append-only. Repeating a requestId returns the first result.',
    },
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
        'A route that does not belong to the ring template or is not ACTIVE answers 409 like PRODU-012. ' +
        'ROUTE_CHANGED:<version>: expectedRouteVersion no longer matches the route',
      description:
        'Needs CLAIM_DECIDE. Creates an AFTER_SALES production attempt (parent: the latest successful attempt of the ring) and a Work Order on the original Production Package. ' +
        'No Commerce material allocation and no order status change. Assign a jeweler with PRODU-016; the jeweler then uses the normal start, step and complete routes.',
    },
  );
export const ApiListClaimWorkOrderOptions = () =>
  claimDocs(
    '[AFTER-010] Routes and jewelers for a claim repair Work Order',
    ClaimWorkOrderOptionsDto,
    200,
    {
      resource: true,
      conflict:
        'CLAIM_NOT_READY_FOR_REPAIR, OPEN_CLAIM_WORK_ORDER_EXISTS or ORIGINAL_PACKAGE_MISSING: the same reasons POST /admin/claims/{claimId}/work-orders would give now',
      description:
        'Needs CLAIM_DECIDE. Read only. Active routes of the original ring template with their steps, routeVersion and jewelers IAM still accepts. ' +
        'Send the chosen version as expectedRouteVersion when creating the Work Order.',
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
export const ApiGetClaimHandbackSession = () =>
  claimDocs(
    '[AFTER-024] Staff read of the latest handback session of a claim',
    StaffClaimHandbackSessionDto,
    200,
    {
      resource: true,
      description:
        'Needs PICKUP_HANDOVER. Returns the latest session in any status (CREATED, VERIFIED, COMPLETED or EXPIRED) with expiresAt, verifiedAt and completedAt. ' +
        'Never returns the QR token. 404 when the claim has no handback session.',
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
