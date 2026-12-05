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

export const CLAIM_TRIAGE_STATUSES = ['SUBMITTED', 'TRIAGE_PENDING'] as const;
export type ClaimTriageStatus = (typeof CLAIM_TRIAGE_STATUSES)[number];

export const CLAIM_STATUSES = [
  'DRAFT',
  ...CLAIM_TRIAGE_STATUSES,
  'INSPECTION_REQUIRED',
  'DECISION_PENDING',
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

export interface SubmitOwnClaimResponse {
  claimId: string;
  claimNo: string;
  status: 'SUBMITTED';
  submittedAt: string;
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

export interface ClaimEvidenceNote {
  evidenceId: string;
  evidenceNote: string;
  createdAt: string;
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
}

export interface AddOwnClaimEvidenceRequest extends ClaimActorRequest {
  requestId: string;
  evidenceNote: string;
}

export type AddOwnClaimEvidenceResponse = Omit<
  ClaimEvidenceNote,
  'evidenceNote'
>;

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
}

export interface TriageClaimRequest extends ClaimActorRequest {
  proposedClaimType: PhysicalClaimType;
  reason: string;
}

export interface TriageClaimResponse {
  claimId: string;
  status: 'TRIAGE_PENDING';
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
  triageClaim(
    request: TriageClaimRequest,
    metadata?: Metadata,
  ): Observable<TriageClaimResponse>;
}
