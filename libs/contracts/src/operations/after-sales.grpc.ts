import type { CertifiedStoneDecision } from '../commerce/inventory.grpc';
import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type { WorkOrderPlanningRoute } from './production.grpc';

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
      /** A closed claim consumed a plan use of this ring (it caps the refund). */
      readonly maintenancePlanUsed?: boolean;
      /** C3: another open claim of this ring holds a plan use; the suggested refund leaves the plan price out. */
      readonly maintenancePlanReserved?: boolean;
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

/**
 * Statuses the admin claim list accepts as a filter: the queue statuses plus the open
 * post-triage ones. Without a filter the list still shows only CLAIM_TRIAGE_STATUSES.
 */
export const CLAIM_QUEUE_FILTER_STATUSES = [
  ...CLAIM_TRIAGE_STATUSES,
  'RESOLUTION_IN_PROGRESS',
  'READY_FOR_RETURN',
] as const;
export type ClaimQueueFilterStatus =
  (typeof CLAIM_QUEUE_FILTER_STATUSES)[number];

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
/** Staff intake also accepts a scanned PDF (replacement consent), as the former private-file upload did. */
export const CLAIM_STAFF_EVIDENCE_CONTENT_TYPES = [
  ...CLAIM_EVIDENCE_CONTENT_TYPES,
  'application/pdf',
] as const;
export type ClaimStaffEvidenceContentType =
  (typeof CLAIM_STAFF_EVIDENCE_CONTENT_TYPES)[number];
export const CLAIM_EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const CLAIM_EVIDENCE_MAX_UPLOADS = 5;

export interface InitiateClaimEvidenceUploadRequest extends ClaimActorRequest {
  requestId: string;
  contentType: ClaimStaffEvidenceContentType;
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
  handbackSessionId?: string;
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
  /**
   * C-ETA: Vietnam calendar date (YYYY-MM-DD) of the Manager's target completion. Absent while
   * not set and once the claim is READY_FOR_RETURN or ended. Never an internal SLA deadline.
   */
  estimatedCompletionDate?: string;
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
  status?: ClaimQueueFilterStatus;
  claimType?: PhysicalClaimType;
  slaOverdue?: boolean;
}

export interface ClaimTriageQueueItem {
  summary: ClaimSummary;
  issueCategory: string;
  description: string;
  latestEvidenceNote?: string;
  evidenceRevision: number;
  slaOverdue: boolean;
}

export interface TriageClaimRequest extends ClaimActorRequest {
  proposedClaimType: PhysicalClaimType;
  reason: string;
  expectedEvidenceRevision: number;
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

/** AFTER-009. */
export interface RecordClaimCustodyEventRequest extends ClaimActorRequest {
  requestId: string;
  expectedCustodyEventId: string;
  action: 'TO_JEWELER' | 'TO_STORE' | 'RETAIN_RETURN';
  holderId?: string;
  expectedWorkOrderId?: string;
  conditionNote: string;
  location: string;
}

export interface RecordClaimCustodyEventResponse {
  holder?: string;
  occurredAt?: string;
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
  expectedRouteVersion?: number;
}

/** Same shape as the production planning routes; built from the claim context. */
export interface ClaimWorkOrderOptionsResponse {
  routes: WorkOrderPlanningRoute[];
}

export interface StartClaimRepairResponse {
  workOrderId: string;
  workOrderNo: string;
  productionAttemptId: string;
  status: string;
}

export interface ClaimTimelineEvent {
  consentEvidenceUrl?: string;
  replacementCertificateNumber?: string;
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
  /** Present only for a legacy proposal still awaiting confirmation (decisions now take effect at once). */
  currentProposal?: ClaimCurrentProposal;
  /** The decision currently in effect; absent when there is none. */
  activeDecision?: ClaimActiveDecision;
  sla?: ClaimSla;
}

export const CLAIM_SLA_MILESTONE_CODES = [
  'TRIAGE',
  'DECISION',
  'INSPECTION',
  'QUOTE',
  'COMPLETION',
] as const;
export type ClaimSlaMilestoneCode = (typeof CLAIM_SLA_MILESTONE_CODES)[number];

export interface ClaimSlaMilestone {
  milestone: ClaimSlaMilestoneCode;
  startedAt: string;
  dueAt: string;
  metAt?: string;
  overdueAt?: string;
  pausedAt?: string;
  pauseReason?: string;
}

export interface ClaimSla {
  milestones: ClaimSlaMilestone[];
  overdue: boolean;
  paused: boolean;
}

export interface PauseClaimSlaRequest {
  actor: VerifiedActor;
  claimId: string;
  milestone: string;
  reason: string;
}

export interface UpdateClaimTargetCompletionRequest {
  actor: VerifiedActor;
  claimId: string;
  requestId: string;
  targetCompletionAt: string;
  reason: string;
}

export interface ClaimTargetCompletion {
  claimId: string;
  targetCompletionAt: string;
  completion?: ClaimSlaMilestone;
}

export interface ResumeClaimSlaRequest {
  actor: VerifiedActor;
  claimId: string;
  milestone: string;
}

export interface HolidayDeliveryImpact {
  affectedDeliveryCount: number;
  affectedOrderIds: string[];
  /** B7: Store-pickup appointments already SCHEDULED on that date. */
  affectedPickupCount: number;
  affectedPickupOrderIds: string[];
}

export interface BusinessHoliday {
  id: string;
  date: string;
  name: string;
  createdByUserId: string;
  createdAt: string;
  /** Only in the CreateBusinessHoliday response (B4/B5): home deliveries already SCHEDULED on that date. */
  deliveryImpact?: HolidayDeliveryImpact;
}

export interface ListBusinessHolidaysRequest {
  actor: VerifiedActor;
  year?: number;
}

export interface ListBusinessHolidaysResponse {
  items: BusinessHoliday[];
}

export interface CreateBusinessHolidayRequest {
  actor: VerifiedActor;
  date: string;
  name: string;
}

export interface DeleteBusinessHolidayRequest {
  actor: VerifiedActor;
  id?: string;
  date?: string;
}

export interface DeleteBusinessHolidayResponse {
  id: string;
  date: string;
}

export interface ClaimActiveDecision {
  decisionEventId: string;
  decisionVersion: number;
  decisionCode: string;
  serviceCode?: string;
  requestedSize?: number;
  approvedAmount?: number;
  decidedByUserId?: string;
  decidedAt: string;
}

export interface ClaimCurrentProposal {
  decision: string;
  decisionVersion: number;
  evidenceRevision: number;
  proposedBy: string;
  proposedAt: string;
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
  expectedDecisionVersion?: number;
  resolutionNote?: string;
  requestId: string;
  closingNote?: string;
  refundTransactionRef?: string;
}

export interface CloseClaimResponse {
  resolutionOutcome?: string;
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

/** AFTER-024 staff read. No QR token. */
export interface StaffClaimHandbackSession {
  sessionId: string;
  claimId: string;
  status: string;
  expiresAt: string;
  verifiedAt?: string;
  completedAt?: string;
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

/** Decisions that start work on the ring: the Manager must set the target completion (SLA COMPLETION). */
export const CLAIM_DECISIONS_WITH_TARGET_COMPLETION = [
  'APPROVE_WARRANTY',
  'APPROVE_PLAN_MAINTENANCE',
  'APPROVE_PAID_MAINTENANCE',
  'APPROVE_REWORK',
  'APPROVE_REMAKE',
] as const;

/** Longest target completion accepted, counted from now. */
export const CLAIM_TARGET_COMPLETION_MAX_DAYS = 365;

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
  readonly expectedEvidenceRevision: number;
  readonly decision: ClaimResolutionDecision;
  readonly reason: string;
  readonly serviceCode?: string;
  readonly amount?: number;
  readonly refundTransactionId?: string;
  readonly requestedSize?: number;
  readonly certifiedStoneDecisions?: ClaimCertifiedStoneDecision[];
  /** ISO-8601; required for the decisions in CLAIM_DECISIONS_WITH_TARGET_COMPLETION. */
  readonly targetCompletionAt?: string;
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
  /** Upload ids from the staff evidence upload route (AFTER-006); at least one. */
  readonly uploadIds: readonly string[];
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
  /** True while a Work Order of the claim is IN_PROGRESS (started by the jeweler). */
  readonly workOrderInProgress?: boolean;
}

export interface ListClaimTimelineRequest
  extends ClaimActorRequest, ClaimPage {}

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
  recordClaimCustodyEvent(
    request: RecordClaimCustodyEventRequest,
    metadata?: Metadata,
  ): Observable<RecordClaimCustodyEventResponse>;
  startClaimRepair(
    request: StartClaimRepairRequest,
    metadata?: Metadata,
  ): Observable<StartClaimRepairResponse>;
  listClaimWorkOrderOptions(
    request: ClaimActorRequest,
    metadata?: Metadata,
  ): Observable<ClaimWorkOrderOptionsResponse>;
  getClaimTimeline(
    request: ClaimActorRequest,
    metadata?: Metadata,
  ): Observable<ClaimTimeline>;
  authorizeClaimRefund(
    request: AuthorizeClaimRefundRequest,
    metadata?: Metadata,
  ): Observable<AuthorizeClaimRefundResponse>;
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
  getClaimHandbackSession(
    request: ClaimActorRequest,
    metadata?: Metadata,
  ): Observable<StaffClaimHandbackSession>;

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

  listClaimTimeline(
    request: ListClaimTimelineRequest,
    metadata?: Metadata,
  ): Observable<ClaimPageResult<ClaimTimelineEvent>>;
  pauseClaimSla(
    request: PauseClaimSlaRequest,
    metadata?: Metadata,
  ): Observable<ClaimSlaMilestone>;
  resumeClaimSla(
    request: ResumeClaimSlaRequest,
    metadata?: Metadata,
  ): Observable<ClaimSlaMilestone>;
  updateClaimTargetCompletion(
    request: UpdateClaimTargetCompletionRequest,
    metadata?: Metadata,
  ): Observable<ClaimTargetCompletion>;
  listBusinessHolidays(
    request: ListBusinessHolidaysRequest,
    metadata?: Metadata,
  ): Observable<ListBusinessHolidaysResponse>;
  createBusinessHoliday(
    request: CreateBusinessHolidayRequest,
    metadata?: Metadata,
  ): Observable<BusinessHoliday>;
  deleteBusinessHoliday(
    request: DeleteBusinessHolidayRequest,
    metadata?: Metadata,
  ): Observable<DeleteBusinessHolidayResponse>;
}
