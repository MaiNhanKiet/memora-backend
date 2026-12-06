import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const AFTER_SALES_PACKAGE = 'memora.after_sales.v1';
export const AFTER_SALES_CLAIMS_SERVICE_NAME = 'AfterSalesClaimsService';

export enum ClaimQuoteAction {
  UNSPECIFIED = 0,
  VIEW_QUOTE = 1,
  ACCEPT_QUOTE = 2,
  PAY_QUOTE = 3,
}

export interface AuthorizeClaimQuoteAccessRequest {
  readonly actor: VerifiedActor;
  readonly claimId: string;
  readonly action: ClaimQuoteAction;
}

export interface AuthorizeClaimQuoteAccessResponse {
  readonly allowed: boolean;
}

export interface GetReturnReceiptForRefundRequest {
  readonly claimId: string;
}

export type GetReturnReceiptForRefundResponse =
  | { readonly eligible: false }
  | {
      readonly eligible: true;
      readonly orderId: string;
      readonly ringItemId: string;
      readonly receiptId: string;
    };

export const PHYSICAL_CLAIM_TYPES = [
  'WARRANTY',
  'MAINTENANCE',
  'RETURN',
] as const;
export type PhysicalClaimType = (typeof PHYSICAL_CLAIM_TYPES)[number];

/** What staff see in the queue: legacy intake statuses plus what the Manager acts on now. */
export const CLAIM_TRIAGE_STATUSES = [
  'SUBMITTED',
  'TRIAGE_PENDING',
  'DECISION_PENDING',
  'INSPECTION_REQUIRED',
  'NEED_MORE_INFO',
] as const;
export type ClaimTriageStatus = (typeof CLAIM_TRIAGE_STATUSES)[number];

export const CLAIM_STATUSES = [
  'DRAFT',
  ...CLAIM_TRIAGE_STATUSES,
  'RESOLUTION_IN_PROGRESS',
  'READY_FOR_RETURN',
  'CLOSED',
  'REJECTED',
  'CANCELLED',
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export interface SubmitOwnClaimRequest {
  actor: VerifiedActor;
  requestId: string;
  orderId: string;
  ringItemId: string;
  claimType: PhysicalClaimType;
  issueCategory: string;
  description: string;
  discoveredAt?: string;
  requestedResolution?: string;
  evidenceNote?: string;
}

/** Store staff creating a claim for the order owner (AFTER-020). The requester is never sent. */
export interface SubmitClaimOnBehalfRequest extends SubmitOwnClaimRequest {
  customerVerificationNote: string;
}

export interface SubmitOwnClaimResponse {
  claimId: string;
  claimNo: string;
  /** Automatic triage moves a new claim to DECISION_PENDING in the same transaction. */
  status: 'SUBMITTED' | 'DECISION_PENDING';
  submittedAt: string;
  eligibility?: ClaimEligibilityPreview;
}

export interface CancelOwnClaimRequest extends ClaimActorRequest {
  requestId: string;
  reason?: string;
}

export interface CancelOwnClaimResponse {
  claimId: string;
  status: 'CANCELLED';
  cancelledAt: string;
}

export const CLAIM_EVIDENCE_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type ClaimEvidenceContentType =
  (typeof CLAIM_EVIDENCE_CONTENT_TYPES)[number];
export const CLAIM_EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const CLAIM_EVIDENCE_MAX_UPLOADS = 5;

export interface InitiateClaimEvidenceUploadRequest extends ClaimActorRequest {
  requestId: string;
  contentType: ClaimEvidenceContentType;
  byteSize: number;
}

export interface InitiateClaimEvidenceUploadResponse {
  uploadId: string;
  uploadUrl: string;
  uploadHeaders?: Record<string, string>;
  expiresAt: string;
}

export interface ClaimActorRequest {
  actor: VerifiedActor;
  claimId: string;
}

export interface ClaimPage {
  page: number;
  limit: number;
}

export interface ListOwnClaimsRequest extends ClaimPage {
  actor: VerifiedActor;
  status?: ClaimStatus;
}

export interface ClaimSummary {
  claimId: string;
  claimNo: string;
  orderId: string;
  ringItemId: string;
  claimType: string;
  status: string;
  submittedAt: string;
}

export interface ClaimPageResult<T> extends ClaimPage {
  items?: T[];
  total: number;
}

export interface ClaimEvidencePhoto {
  uploadId: string;
  contentType: string;
  url: string;
  expiresAt: string;
}

export interface ClaimEvidenceNote {
  evidenceId: string;
  /** Empty when the evidence has photos only. */
  evidenceNote: string;
  createdAt: string;
  photos?: ClaimEvidencePhoto[];
}

export interface ClaimStatusEntry {
  status: string;
  occurredAt: string;
}

export interface ClaimEligibilityPreview {
  warrantyUntil: string;
  withinWarrantyWindow: boolean;
  directReturnUntil: string;
  withinDirectReturnWindow: boolean;
  maintenancePlanCoverage: 'NOT_EVALUATED';
}

export interface OwnClaimDetails {
  summary: ClaimSummary;
  issueCategory: string;
  description: string;
  discoveredAt?: string;
  requestedResolution?: string;
  handedOverAt: string;
  timeline?: ClaimStatusEntry[];
  evidence?: ClaimEvidenceNote[];
  eligibility?: ClaimEligibilityPreview;
  evidenceRevision: number;
  requiredInfo?: string;
}

export interface AddOwnClaimEvidenceRequest extends ClaimActorRequest {
  requestId: string;
  evidenceNote?: string;
  uploadIds?: string[];
}

export interface AddOwnClaimEvidenceResponse {
  evidenceId: string;
  createdAt: string;
  evidenceRevision: number;
}

export interface ListClaimTriageQueueRequest extends ClaimPage {
  actor: VerifiedActor;
  status?: ClaimTriageStatus;
  claimType?: PhysicalClaimType;
}

export interface ClaimTriageQueueItem {
  summary: ClaimSummary;
  issueCategory: string;
  description: string;
  latestEvidenceNote?: string;
  evidenceRevision: number;
}

export interface TriageClaimRequest extends ClaimActorRequest {
  proposedClaimType: PhysicalClaimType;
  reason: string;
  expectedEvidenceRevision: number;
}

export const CLAIM_DECISIONS = [
  'REQUEST_INFO',
  'REQUIRE_INSPECTION',
  'WARRANTY',
  'MAINTENANCE',
  'RETURN',
  'REJECT',
] as const;
export type ClaimDecision = (typeof CLAIM_DECISIONS)[number];

export interface DecideClaimRequest extends ClaimActorRequest {
  requestId: string;
  expectedEvidenceRevision: number;
  decision: ClaimDecision;
  reason: string;
  policyBasis?: string;
  requiredInfo?: string;
}

export interface DecideClaimResponse {
  claimId: string;
  status: ClaimStatus;
  claimType: string;
  decisionId: string;
  decidedAt: string;
}

export interface GetClaimEligibilityRequest extends ClaimActorRequest {
  /** Set by the Gateway only on the Manager route (CLAIM_DECIDE). */
  adminScope: boolean;
}

export interface ClaimPlanEligibility {
  planCode: string;
  status: string;
  endsAt?: string;
  currentPeriod?: {
    startsAt: string;
    endsAt: string;
    used: number;
    limit: number;
  };
  usableAtSubmission: boolean;
}

export interface ClaimEligibility {
  handedOverAt: string;
  warranty: { until: string; coveredAtSubmission: boolean };
  directReturn: { until: string; openAtSubmission: boolean };
  plan?: ClaimPlanEligibility;
}

export interface TriageClaimResponse {
  claimId: string;
  status: 'TRIAGE_PENDING' | 'DECISION_PENDING';
  proposedClaimType: PhysicalClaimType;
  triagedAt: string;
}

/** AFTER-006. The receiver is the acting staff member; the Gateway never sends one. */
export interface RecordClaimIntakeRequest extends ClaimActorRequest {
  requestId: string;
  conditionNote: string;
  uploadIds: string[];
  stoneCertificateRef?: string;
  identityCheckNote: string;
}

export interface RecordClaimIntakeResponse {
  custodyEventId: string;
  eventType: string;
  holder: string;
  receivedAt: string;
}

export const CLAIM_CUSTODY_TARGETS = ['STORE', 'JEWELER'] as const;
export type ClaimCustodyTarget = (typeof CLAIM_CUSTODY_TARGETS)[number];

/** AFTER-009. */
export interface RecordClaimCustodyEventRequest extends ClaimActorRequest {
  requestId: string;
  toHolderType: ClaimCustodyTarget;
  toHolderUserId?: string;
  workOrderId?: string;
  conditionNote?: string;
  location?: string;
}

export interface RecordClaimCustodyEventResponse {
  custodyEventId: string;
  from: string;
  to: string;
  handoffAt: string;
}

/** AFTER-010. */
export interface StartClaimRepairRequest extends ClaimActorRequest {
  requestId: string;
  routeId: string;
  reason: string;
}

export interface StartClaimRepairResponse {
  workOrderId: string;
  workOrderNo: string;
  productionAttemptId: string;
  status: string;
}

export interface ClaimTimelineEvent {
  eventId: string;
  eventType: string;
  fromStatus?: string;
  toStatus?: string;
  decisionCode?: string;
  actorUserId?: string;
  reason?: string;
  note?: string;
  identityCheckNote?: string;
  stoneCertificateRef?: string;
  photos?: ClaimEvidencePhoto[];
  occurredAt: string;
}

export interface ClaimCustodyTimelineEntry {
  custodyEventId: string;
  eventType: string;
  fromHolderType?: string;
  toHolderType: string;
  toHolderUserId?: string;
  workOrderId?: string;
  conditionNote?: string;
  location?: string;
  evidenceAssetId?: string;
  performedByUserId: string;
  receivedByUserId?: string;
  handoffAt: string;
}

export interface ClaimWorkOrderTimelineEntry {
  workOrderId: string;
  workOrderNo: string;
  status: string;
  productionAttemptId: string;
  attemptNo: number;
  attemptType: string;
  attemptStatus: string;
  attemptReason?: string;
  jewelerUserId?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

export interface ClaimQcTimelineEntry {
  qcResultId: string;
  productionAttemptId: string;
  workOrderId?: string;
  result: string;
  disposition?: string;
  notes?: string;
  reviewerUserId: string;
  inspectedAt: string;
}

export interface ClaimHandoverTimelineEntry {
  handoverRecordId: string;
  handoverSessionId: string;
  handoverType: string;
  handoverScope: string;
  ringItemId?: string;
  handoverActorUserId: string;
  completedAt: string;
}

/** AFTER-013. Every list is sorted by time, oldest first. */
export interface ClaimTimeline {
  claim: ClaimSummary;
  processingStatus?: string;
  events?: ClaimTimelineEvent[];
  custody?: ClaimCustodyTimelineEntry[];
  workOrders?: ClaimWorkOrderTimelineEntry[];
  qcResults?: ClaimQcTimelineEntry[];
  handovers?: ClaimHandoverTimelineEntry[];
}

/** AFTER-023. */
export interface AuthorizeClaimRefundRequest extends ClaimActorRequest {
  requestId: string;
  inspectionNote: string;
}

export interface AuthorizeClaimRefundResponse {
  claimId: string;
  processingStatus: string;
  authorizedAt: string;
}

export interface ClaimQcChecklist {
  design: boolean;
  gemstone: boolean;
  size: boolean;
  finishing: boolean;
  safety: boolean;
}

export const CLAIM_QC_RESULTS = ['PASS', 'FAIL'] as const;
export type ClaimQcResult = (typeof CLAIM_QC_RESULTS)[number];

/** AFTER-011. Only REWORK is supported in phase 3. */
export const CLAIM_QC_DISPOSITIONS = ['REWORK'] as const;
export type ClaimQcDisposition = (typeof CLAIM_QC_DISPOSITIONS)[number];

export interface RecordClaimQcRequest extends ClaimActorRequest {
  requestId: string;
  result: ClaimQcResult;
  checklist: ClaimQcChecklist;
  notes?: string;
  disposition?: ClaimQcDisposition;
  uploadIds: string[];
}

export interface RecordClaimQcResponse {
  qcResultId: string;
  result: string;
  claimStatus: string;
}

/** AFTER-024. */
export interface CreateClaimHandbackSessionRequest extends ClaimActorRequest {
  requestId: string;
  recipientName: string;
}

export interface ClaimHandbackSessionResponse {
  sessionId: string;
  claimId: string;
  status: string;
  expiresAt: string;
}

/** AFTER-012. */
export interface CloseClaimRequest extends ClaimActorRequest {
  requestId: string;
  closingNote?: string;
  refundTransactionRef?: string;
}

export interface CloseClaimResponse {
  claimId: string;
  status: string;
  closedAt: string;
}

/** AFTER-025. Same data as the FULFI-002 claim branch. */
export interface OwnClaimHandbackSession {
  sessionId: string;
  claimId: string;
  status: string;
  expiresAt: string;
  qrToken?: string;
  verifiedAt?: string;
}

export interface AfterSalesClaimsServiceClient {
  authorizeClaimQuoteAccess(
    request: AuthorizeClaimQuoteAccessRequest,
    metadata?: Metadata,
  ): Observable<AuthorizeClaimQuoteAccessResponse>;
  getReturnReceiptForRefund(
    request: GetReturnReceiptForRefundRequest,
    metadata?: Metadata,
  ): Observable<GetReturnReceiptForRefundResponse>;
  submitOwnClaim(
    request: SubmitOwnClaimRequest,
    metadata?: Metadata,
  ): Observable<SubmitOwnClaimResponse>;
  listOwnClaims(
    request: ListOwnClaimsRequest,
    metadata?: Metadata,
  ): Observable<ClaimPageResult<ClaimSummary>>;
  getOwnClaim(
    request: ClaimActorRequest,
    metadata?: Metadata,
  ): Observable<OwnClaimDetails>;
  addOwnClaimEvidence(
    request: AddOwnClaimEvidenceRequest,
    metadata?: Metadata,
  ): Observable<AddOwnClaimEvidenceResponse>;
  listClaimTriageQueue(
    request: ListClaimTriageQueueRequest,
    metadata?: Metadata,
  ): Observable<ClaimPageResult<ClaimTriageQueueItem>>;
  triageClaim(
    request: TriageClaimRequest,
    metadata?: Metadata,
  ): Observable<TriageClaimResponse>;
  decideClaim(
    request: DecideClaimRequest,
    metadata?: Metadata,
  ): Observable<DecideClaimResponse>;
  getClaimEligibility(
    request: GetClaimEligibilityRequest,
    metadata?: Metadata,
  ): Observable<ClaimEligibility>;
  submitClaimOnBehalf(
    request: SubmitClaimOnBehalfRequest,
    metadata?: Metadata,
  ): Observable<SubmitOwnClaimResponse>;
  cancelOwnClaim(
    request: CancelOwnClaimRequest,
    metadata?: Metadata,
  ): Observable<CancelOwnClaimResponse>;
  initiateClaimEvidenceUpload(
    request: InitiateClaimEvidenceUploadRequest,
    metadata?: Metadata,
  ): Observable<InitiateClaimEvidenceUploadResponse>;
  initiateStaffClaimEvidenceUpload(
    request: InitiateClaimEvidenceUploadRequest,
    metadata?: Metadata,
  ): Observable<InitiateClaimEvidenceUploadResponse>;
  recordClaimIntake(
    request: RecordClaimIntakeRequest,
    metadata?: Metadata,
  ): Observable<RecordClaimIntakeResponse>;
  recordClaimCustodyEvent(
    request: RecordClaimCustodyEventRequest,
    metadata?: Metadata,
  ): Observable<RecordClaimCustodyEventResponse>;
  startClaimRepair(
    request: StartClaimRepairRequest,
    metadata?: Metadata,
  ): Observable<StartClaimRepairResponse>;
  getClaimTimeline(
    request: ClaimActorRequest,
    metadata?: Metadata,
  ): Observable<ClaimTimeline>;
  authorizeClaimRefund(
    request: AuthorizeClaimRefundRequest,
    metadata?: Metadata,
  ): Observable<AuthorizeClaimRefundResponse>;
  recordClaimQc(
    request: RecordClaimQcRequest,
    metadata?: Metadata,
  ): Observable<RecordClaimQcResponse>;
  createClaimHandbackSession(
    request: CreateClaimHandbackSessionRequest,
    metadata?: Metadata,
  ): Observable<ClaimHandbackSessionResponse>;
  closeClaim(
    request: CloseClaimRequest,
    metadata?: Metadata,
  ): Observable<CloseClaimResponse>;
  getOwnClaimHandbackSession(
    request: ClaimActorRequest,
    metadata?: Metadata,
  ): Observable<OwnClaimHandbackSession>;
}
