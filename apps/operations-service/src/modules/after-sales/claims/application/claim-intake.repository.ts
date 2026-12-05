import type {
  AddOwnClaimEvidenceResponse,
  ClaimPageResult,
  ClaimSummary,
  ClaimTriageQueueItem,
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

export interface ClaimRequester {
  readonly customerIdentityId: string;
  readonly userId?: string;
  readonly submittedOnBehalf?: boolean;
}

export interface ClaimOrigin {
  readonly source: 'SALE_PICKUP';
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

export interface ClaimEvidencePhoto {
  readonly evidenceId: string;
  readonly key: string;
  readonly checksum: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}

export interface ClaimIntakeRepository {
  findSubmissionReplay(
    requestId: string,
    customerIdentityId: string,
    fingerprint: string,
  ): Promise<SubmitOwnClaimResponse | undefined>;
  submit(
    claim: ClaimSubmission,
    requester: ClaimRequester,
    fingerprint: string,
    origin: ClaimOrigin,
    submittedAt: Date,
  ): Promise<SubmitOwnClaimResponse>;
  listOwn(
    customerIdentityId: string,
    filters: Omit<ListOwnClaimsRequest, 'actor'>,
  ): Promise<ClaimPageResult<ClaimSummary>>;
  getOwn(claimId: string, customerIdentityId: string): Promise<OwnClaimDetails>;
  listPhotos(
    claimIds: readonly string[],
  ): Promise<ReadonlyMap<string, ClaimEvidencePhoto[]>>;
  appendEvidence(
    claimId: string,
    requestId: string,
    evidenceNote: string,
    requester: ClaimRequester,
    photos: readonly ClaimEvidencePhoto[],
  ): Promise<AddOwnClaimEvidenceResponse>;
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
    eligibility: NonNullable<OwnClaimDetails['eligibility']>,
  ): Promise<TriageClaimResponse>;
}
