import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { CertifiedStoneDecision } from '../commerce/inventory.grpc';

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
      readonly maintenancePlanUsed?: boolean;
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
  handbackSessionId?: string;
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

export const PURCHASED_MAINTENANCE_PLAN_STATUSES = [
  'PENDING',
  'ACTIVE',
  'SUSPENDED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type PurchasedMaintenancePlanStatus =
  (typeof PURCHASED_MAINTENANCE_PLAN_STATUSES)[number];

export interface PurchasedMaintenancePlan {
  readonly maintenancePlanId: string;
  readonly ringItemId: string;
  readonly planCode: string;
  readonly planName: string;
  readonly policyVersion: string;
  readonly status: PurchasedMaintenancePlanStatus;
  readonly startsAt?: string;
  readonly endsAt?: string;
  readonly activatedAt?: string;
}

export const CLAIM_MAINTENANCE_ELIGIBILITY_REASONS = [
  'ELIGIBLE',
  'PLAN_NOT_AVAILABLE',
  'PLAN_NOT_ACTIVE',
  'OUTSIDE_PLAN_PERIOD',
  'SERVICE_NOT_COVERED',
  'QUOTA_EXHAUSTED',
] as const;
export type ClaimMaintenanceEligibilityReason =
  (typeof CLAIM_MAINTENANCE_ELIGIBILITY_REASONS)[number];

export interface GetClaimMaintenanceEligibilityRequest extends ClaimActorRequest {
  readonly serviceCode?: string;
}
export interface ClaimMaintenanceEligibilityResponse {
  readonly claimId: string;
  readonly ringItemId: string;
  readonly eligible: boolean;
  readonly reason: ClaimMaintenanceEligibilityReason;
  readonly plan?: PurchasedMaintenancePlan;
  readonly coveredServices?: readonly string[];
  readonly excludedServices?: readonly string[];
  readonly periodStartsAt?: string;
  readonly periodEndsAt?: string;
  readonly maxBenefits: number;
  readonly used: number;
  readonly reserved: number;
  readonly remaining: number;
}
export interface ListPurchasedMaintenancePlansRequest extends ClaimPage {
  readonly actor: VerifiedActor;
  readonly ringItemId?: string;
  readonly planCode?: string;
  readonly status?: PurchasedMaintenancePlanStatus;
}
export interface EnsurePurchasedMaintenancePlanRequest {
  readonly actor: VerifiedActor;
  readonly ringItemId: string;
}
export interface EnsurePurchasedMaintenancePlanResponse {
  readonly plan: PurchasedMaintenancePlan;
  readonly created: boolean;
}

export const CLAIM_RESOLUTION_DECISIONS = [
  'REQUEST_MORE_INFO',
  'REQUEST_INSPECTION',
  'APPROVE_WARRANTY',
  'APPROVE_PLAN_MAINTENANCE',
  'APPROVE_PAID_MAINTENANCE',
  'APPROVE_RETURN',
  'APPROVE_SERVICE_REFUND',
  'APPROVE_REWORK',
  'APPROVE_REMAKE',
  'APPROVE_SCRAP',
  'REJECT',
  'CONFIRM_PROPOSAL',
] as const;
export type ClaimResolutionDecision =
  (typeof CLAIM_RESOLUTION_DECISIONS)[number];

export interface ClaimCertifiedStoneDecision extends CertifiedStoneDecision {
  readonly consentEvidenceId?: string;
}

export interface RecordClaimDecisionRequest extends ClaimActorRequest {
  readonly requestId: string;
  readonly expectedDecisionVersion: number;
  readonly decision: ClaimResolutionDecision;
  readonly reason: string;
  readonly serviceCode?: string;
  readonly amount?: number;
  readonly refundTransactionId?: string;
  readonly requestedSize?: number;
  readonly certifiedStoneDecisions?: ClaimCertifiedStoneDecision[];
}
export interface ClaimDecisionResponse {
  readonly claimEventId: string;
  readonly decisionVersion: number;
  readonly status: string;
  readonly processingStatus: string;
}

export interface ClaimPrivateFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}
export interface GetRefundEvidenceDownloadRequest {
  readonly refundTransactionId: string;
  readonly requestId: string;
  readonly key: string;
  readonly contentType: string;
}
export interface StoreRefundEvidenceRequest {
  readonly refundTransactionId: string;
  readonly requestId: string;
  readonly evidence: ClaimPrivateFile;
}
export interface StoredRefundEvidence {
  readonly key: string;
  readonly checksum: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}
export interface ReceiveClaimRingRequest extends ClaimActorRequest {
  readonly requestId: string;
  readonly ringItemId: string;
  readonly purpose: 'INSPECTION' | 'SERVICE' | 'RETURN' | 'STONE_CONSENT';
  readonly inspectionEventId?: string;
  readonly replacementGemstoneId?: string;
  readonly replacementCertificateNumber?: string;
  readonly conditionNote: string;
  readonly location: string;
  readonly certificateNo?: string;
  readonly evidence?: ClaimPrivateFile;
}
export interface RecordClaimCustodyEventRequest extends ClaimActorRequest {
  readonly requestId: string;
  readonly expectedCustodyEventId: string;
  readonly action: 'TO_JEWELER' | 'TO_STORE' | 'RETAIN_RETURN';
  readonly location: string;
  readonly conditionNote: string;
  readonly holderId?: string;
}
export interface ClaimCustodyResponse {
  readonly evidenceId?: string;
  readonly custodyEventId: string;
  readonly holder: string;
  readonly occurredAt: string;
}
export interface GetClaimExecutionContextRequest {
  readonly claimId: string;
}
export interface ClaimExecutionContext {
  readonly certifiedStoneDecisions?: ClaimCertifiedStoneDecision[];
  readonly certifiedInspectionEventId?: string;
  readonly claimId: string;
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly status: string;
  readonly processingStatus?: string;
  readonly decisionEventId?: string;
  readonly serviceCode?: string;
  readonly approvedAmount?: number;
  readonly ownerIdentityId: string;
  readonly custodyId?: string;
  readonly holder?: string;
  readonly decisionCode?: string;
  readonly decisionReason?: string;
  readonly decisionVersion?: number;
  readonly approvedServiceRefundId?: string;
  readonly holderUserId?: string;
  readonly scrapAttemptId?: string;
  readonly scrapQcResultId?: string;
  readonly requestedSize?: number;
}
export interface CloseClaimRequest extends ClaimActorRequest {
  readonly requestId: string;
  readonly expectedDecisionVersion: number;
  readonly resolutionNote: string;
}
export interface CloseClaimResponse {
  readonly claimId: string;
  readonly status: string;
  readonly closedAt: string;
  readonly resolutionOutcome: string;
}
export interface ListClaimTimelineRequest
  extends ClaimActorRequest, ClaimPage {}
export interface ClaimTimelineEvent {
  readonly consentEvidenceUrl?: string;
  readonly replacementCertificateNumber?: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly occurredAt: string;
  readonly decisionCode?: string;
  readonly fromStatus?: string;
  readonly toStatus?: string;
  readonly reason?: string;
  readonly actorUserId?: string;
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
  getClaimMaintenanceEligibility(
    request: GetClaimMaintenanceEligibilityRequest,
    metadata?: Metadata,
  ): Observable<ClaimMaintenanceEligibilityResponse>;

  listPurchasedMaintenancePlans(
    request: ListPurchasedMaintenancePlansRequest,
    metadata?: Metadata,
  ): Observable<ClaimPageResult<PurchasedMaintenancePlan>>;

  ensurePurchasedMaintenancePlan(
    request: EnsurePurchasedMaintenancePlanRequest,
    metadata?: Metadata,
  ): Observable<EnsurePurchasedMaintenancePlanResponse>;

  recordClaimDecision(
    request: RecordClaimDecisionRequest,
    metadata?: Metadata,
  ): Observable<ClaimDecisionResponse>;

  receiveClaimRing(
    request: ReceiveClaimRingRequest,
    metadata?: Metadata,
  ): Observable<ClaimCustodyResponse>;

  recordClaimCustodyEvent(
    request: RecordClaimCustodyEventRequest,
    metadata?: Metadata,
  ): Observable<ClaimCustodyResponse>;

  getRefundEvidenceDownload(
    request: GetRefundEvidenceDownloadRequest,
    metadata?: Metadata,
  ): Observable<{ url: string }>;

  storeRefundEvidence(
    request: StoreRefundEvidenceRequest,
    metadata?: Metadata,
  ): Observable<StoredRefundEvidence>;

  getClaimExecutionContext(
    request: GetClaimExecutionContextRequest,
    metadata?: Metadata,
  ): Observable<ClaimExecutionContext>;

  closeClaim(
    request: CloseClaimRequest,
    metadata?: Metadata,
  ): Observable<CloseClaimResponse>;

  listClaimTimeline(
    request: ListClaimTimelineRequest,
    metadata?: Metadata,
  ): Observable<ClaimPageResult<ClaimTimelineEvent>>;

  initiateClaimEvidenceUpload(
    request: InitiateClaimEvidenceUploadRequest,
    metadata?: Metadata,
  ): Observable<InitiateClaimEvidenceUploadResponse>;
}
