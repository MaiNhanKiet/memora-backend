import type {
  AddOwnClaimEvidenceResponse,
  CancelOwnClaimResponse,
  ClaimDecision,
  ClaimEligibilityPreview,
  ClaimEvidenceNote,
  ClaimPageResult,
  ClaimSummary,
  ClaimTriageQueueItem,
  DecideClaimResponse,
  ListClaimTriageQueueRequest,
  ListOwnClaimsRequest,
  OwnClaimDetails,
  PhysicalClaimType,
  SubmitOwnClaimResponse,
  TriageClaimResponse,
} from '@app/contracts';

export const CLAIM_INTAKE_REPOSITORY = Symbol('CLAIM_INTAKE_REPOSITORY');

export interface ClaimSubmission {
  readonly requestId: string;
  readonly orderId: string;
  readonly ringItemId: string;
  readonly claimType: PhysicalClaimType;
  readonly issueCategory: string;
  readonly description: string;
  readonly discoveredAt?: string;
  readonly requestedResolution?: string;
  readonly evidenceNote?: string;
}

/** The customer identity acting on a claim: a signed-in customer or a verified guest. */
export interface ClaimRequester {
  readonly customerIdentityId: string;
  /** Absent for a verified guest. */
  readonly userId?: string;
}

/**
 * Who submits. SELF: the requester is the actor's own customer identity. ON_BEHALF: store
 * staff create the claim for the order owner, who is resolved from Commerce, never sent.
 */
export type ClaimSubmitter =
  | { readonly mode: 'SELF'; readonly requester: ClaimRequester }
  | {
      readonly mode: 'ON_BEHALF';
      readonly staffUserId: string;
      readonly customerVerificationNote: string;
    };

export interface ClaimOrigin {
  readonly source: 'SALE_PICKUP' | 'SALE_DELIVERY';
  readonly handoverId: string;
  readonly handedOverAt: string;
  readonly finalConfirmationId: string;
  readonly ringItemVersionId: string;
}

export interface ClaimTriageContext {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly submittedAt: string;
  readonly origin: ClaimOrigin;
}

export interface ClaimTriageDecision {
  readonly claimId: string;
  readonly managerId: string;
  readonly proposedClaimType: PhysicalClaimType;
  readonly reason: string;
  readonly expectedEvidenceRevision: number;
}

export interface ClaimDecisionInput {
  readonly claimId: string;
  readonly requestId: string;
  readonly managerId: string;
  readonly expectedEvidenceRevision: number;
  readonly decision: ClaimDecision;
  readonly reason: string;
  readonly policyBasis?: string;
  readonly requiredInfo?: string;
}

/** Facts that never change after submission; the use case checks decision rules on them. */
export interface ClaimDecisionContext {
  readonly submittedAt: string;
  readonly handedOverAt: string;
}

export interface ClaimEligibilityInput extends ClaimDecisionContext {
  readonly plan?: {
    readonly id: string;
    readonly planCode: string;
    readonly status: string;
    readonly startsAt?: string;
    readonly endsAt?: string;
  };
}

/** A photo attached to a claim. The key stays inside the service. */
export interface StoredEvidencePhoto {
  readonly uploadId: string;
  readonly key: string;
  readonly contentType: string;
}

export interface StoredClaimEvidence extends Omit<ClaimEvidenceNote, 'photos'> {
  readonly photos: readonly StoredEvidencePhoto[];
}

export interface StoredOwnClaimDetails extends Omit<
  OwnClaimDetails,
  'evidence'
> {
  readonly evidence: readonly StoredClaimEvidence[];
}

export interface ClaimEvidenceInput {
  readonly evidenceNote?: string;
  readonly photos: readonly StoredEvidencePhoto[];
}

/** Automatic triage computed at submission (P4). */
export interface ClaimAutoTriage {
  readonly eligibility: ClaimEligibilityPreview;
  readonly suggestion: PhysicalClaimType;
}

export interface ClaimIntakeRepository {
  /**
   * One transaction: locks the claim, replays by requestId, checks the state and the
   * evidence revision, calls `rules` (it throws when a decision rule fails), then writes.
   */
  decide(
    input: ClaimDecisionInput,
    rules: (context: ClaimDecisionContext) => void,
  ): Promise<DecideClaimResponse>;
  /** 404 unless the claim belongs to the identity; an undefined identity means admin scope. */
  getEligibilityInput(
    claimId: string,
    customerIdentityId: string | undefined,
  ): Promise<ClaimEligibilityInput>;
  countClosedPlanClaims(planId: string, from: Date, to: Date): Promise<number>;
  findSubmissionReplay(
    requestId: string,
    submitter: ClaimSubmitter,
    fingerprint: string,
  ): Promise<SubmitOwnClaimResponse | undefined>;
  submit(
    claim: ClaimSubmission,
    submitter: ClaimSubmitter,
    requesterCustomerIdentityId: string,
    fingerprint: string,
    origin: ClaimOrigin,
    autoTriage: ClaimAutoTriage,
    submittedAt: Date,
  ): Promise<SubmitOwnClaimResponse>;
  listOwn(
    customerIdentityId: string,
    filters: Omit<ListOwnClaimsRequest, 'actor'>,
  ): Promise<ClaimPageResult<ClaimSummary>>;
  getOwn(
    claimId: string,
    customerIdentityId: string,
  ): Promise<StoredOwnClaimDetails>;
  /** 404 unless the claim belongs to the customer identity. */
  getOwnStatus(claimId: string, customerIdentityId: string): Promise<string>;
  appendEvidence(
    claimId: string,
    requestId: string,
    evidence: ClaimEvidenceInput,
    requester: ClaimRequester,
  ): Promise<AddOwnClaimEvidenceResponse>;
  cancelOwn(
    claimId: string,
    requestId: string,
    reason: string | undefined,
    requester: ClaimRequester,
  ): Promise<CancelOwnClaimResponse>;
  listQueue(
    filters: Omit<ListClaimTriageQueueRequest, 'actor'>,
  ): Promise<ClaimPageResult<ClaimTriageQueueItem>>;
  findTriageReplay(
    decision: ClaimTriageDecision,
  ): Promise<TriageClaimResponse | undefined>;
  getTriageContext(claimId: string): Promise<ClaimTriageContext>;
  triage(
    decision: ClaimTriageDecision,
    context: ClaimTriageContext,
    eligibility: ClaimEligibilityPreview,
  ): Promise<TriageClaimResponse>;
}
