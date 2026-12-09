import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { isISO8601, isUUID } from 'class-validator';
import {
  CLAIM_EVIDENCE_CONTENT_TYPES,
  CLAIM_EVIDENCE_MAX_BYTES,
  CLAIM_EVIDENCE_MAX_UPLOADS,
  CLAIM_STATUSES,
  CLAIM_QUEUE_FILTER_STATUSES,
  PHYSICAL_CLAIM_TYPES,
  type AddOwnClaimEvidenceRequest,
  type CancelOwnClaimRequest,
  type ClaimStaffEvidenceContentType,
  type ClaimPage,
  type InitiateClaimEvidenceUploadRequest,
  type InitiateClaimEvidenceUploadResponse,
  type ListClaimTriageQueueRequest,
  type ListOwnClaimsRequest,
  type OwnClaimDetails,
  type SubmitClaimOnBehalfRequest,
  type SubmitOwnClaimRequest,
  type TriageClaimRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { GetFullOrderHandoverUseCase } from '../../../fulfillment/handover/application/get-full-order-handover.use-case';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
import {
  eligibilityPreview,
  evidenceObjectKey,
  isTerminalClaimStatus,
  systemSuggestion,
} from '../domain/claim-policy';
import { ClaimReason } from './claim.errors';
import { ClaimEvidenceUseCase } from './claim-evidence.use-case';
import {
  CLAIM_INTAKE_REPOSITORY,
  type ClaimIntakeRepository,
  type ClaimRequester,
  type ClaimSubmission,
  type ClaimSubmitter,
  type StoredEvidencePhoto,
} from './claim-intake.repository';

/** Presigned evidence URLs (upload and read) live for 300 seconds. */
const EVIDENCE_URL_TTL_SECONDS = 300;
const OFFSET_SUFFIX = /T.*(?:Z|[+-]\d{2}:\d{2})$/;

export function requiredText(value: string | undefined, limit: number): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > limit)
    throw new BadRequestException('Invalid claim text');
  return text;
}

export function requiredRevision(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 2147483647) {
    throw new BadRequestException('Invalid evidence revision');
  }
  return value;
}

function optionalText(value: string | undefined, limit: number) {
  return value === undefined ? undefined : requiredText(value, limit);
}

export function normalizedId(value: string, version?: '4'): string {
  if (!isUUID(value, version))
    throw new BadRequestException('Invalid claim identifier');
  return value.toLowerCase();
}

function checkedPage({ page, limit }: ClaimPage): ClaimPage {
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 2147483647 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new BadRequestException('Invalid claim pagination');
  }
  return { page, limit };
}

@Injectable()
export class ClaimIntakeUseCases {
  constructor(
    @Inject(CLAIM_INTAKE_REPOSITORY)
    private readonly claims: ClaimIntakeRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly handover: GetFullOrderHandoverUseCase,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    private readonly evidence: ClaimEvidenceUseCase,
  ) {}

  private readonly logger = new Logger(ClaimIntakeUseCases.name);

  /** AFTER-001: the actor submits for their own customer identity (signed-in or verified guest). */
  submitOwn(request: SubmitOwnClaimRequest, requester: ClaimRequester) {
    return this.submit(request, { mode: 'SELF', requester });
  }

  /** AFTER-020: store staff submit for the order owner, resolved from Commerce. */
  async submitOnBehalf(
    request: SubmitClaimOnBehalfRequest,
    staffUserId: string,
  ) {
    return this.submit(request, {
      mode: 'ON_BEHALF',
      staffUserId,
      customerVerificationNote: requiredText(
        request.customerVerificationNote,
        500,
      ),
    });
  }

  private async submit(
    request: SubmitOwnClaimRequest,
    submitter: ClaimSubmitter,
  ) {
    const submittedAt = new Date();
    const claim = this.normalizeSubmission(request, submittedAt);
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify(
          submitter.mode === 'SELF'
            ? claim
            : [claim, submitter.customerVerificationNote],
        ),
      )
      .digest('hex');
    // Replay first: it must win over the open-claim conflict and the Commerce lookup.
    const replay = await this.claims.findSubmissionReplay(
      claim.requestId,
      submitter,
      fingerprint,
    );
    if (replay) return replay;
    const order = await this.orders.getContext(claim.orderId);
    const requesterCustomerIdentityId =
      submitter.mode === 'SELF'
        ? submitter.requester.customerIdentityId
        : order.ownerIdentityId;
    if (
      !order.ownerIdentityId ||
      order.ownerIdentityId !== requesterCustomerIdentityId
    ) {
      throw new NotFoundException('Order or ring not found');
    }
    if (order.status !== 'COMPLETED') {
      throw new ConflictException(ClaimReason.ORDER_NOT_HANDED_OVER);
    }
    const items = order.items ?? [];
    const ring = items.find(
      ({ ringItemId }) => ringItemId === claim.ringItemId,
    );
    if (!ring) throw new NotFoundException('Order or ring not found');
    const proof = await this.handover.executeFullOrderProofForOrder(
      claim.orderId,
    );
    if (
      !proof ||
      proof.completedAt > submittedAt ||
      proof.finalConfirmationId !== order.finalConfirmationId ||
      proof.items.length !== items.length ||
      !items.every((item) =>
        proof.items.some(
          (handed) =>
            handed.ringItemId === item.ringItemId &&
            handed.ringItemVersionId === item.ringItemVersionId,
        ),
      )
    ) {
      throw new ConflictException(ClaimReason.ORDER_NOT_HANDED_OVER);
    }
    const eligibility = eligibilityPreview(
      proof.completedAt.toISOString(),
      submittedAt.toISOString(),
    );
    return this.claims.submit(
      claim,
      submitter,
      requesterCustomerIdentityId,
      fingerprint,
      {
        source: proof.handoverType,
        handoverId: proof.handoverId,
        handedOverAt: proof.completedAt.toISOString(),
        finalConfirmationId: proof.finalConfirmationId,
        ringItemVersionId: ring.ringItemVersionId,
      },
      {
        eligibility,
        suggestion: systemSuggestion(eligibility, claim.claimType),
      },
      submittedAt,
    );
  }

  listOwn(request: ListOwnClaimsRequest, customerIdentityId: string) {
    if (
      request.status !== undefined &&
      !CLAIM_STATUSES.includes(request.status)
    ) {
      throw new BadRequestException('Invalid claim status');
    }
    return this.claims.listOwn(customerIdentityId, {
      ...checkedPage(request),
      status: request.status,
    });
  }

  async getOwn(
    claimId: string,
    customerIdentityId: string,
  ): Promise<OwnClaimDetails> {
    const details = await this.claims.getOwn(
      normalizedId(claimId),
      customerIdentityId,
    );
    const evidence = await Promise.all(
      details.evidence.map(async (item) => ({
        ...item,
        photos: await Promise.all(
          item.photos.map((photo) => this.signedPhoto(photo)),
        ),
      })),
    );
    return { ...details, evidence };
  }

  async addEvidence(
    request: AddOwnClaimEvidenceRequest,
    requester: ClaimRequester,
  ) {
    const claimId = normalizedId(request.claimId);
    const evidenceNote = request.evidenceNote
      ? requiredText(request.evidenceNote, 1000)
      : undefined;
    const uploadIds = (request.uploadIds ?? []).map((id) =>
      normalizedId(id, '4'),
    );
    if (
      uploadIds.length > CLAIM_EVIDENCE_MAX_UPLOADS ||
      new Set(uploadIds).size !== uploadIds.length ||
      (evidenceNote === undefined && uploadIds.length === 0)
    ) {
      throw new BadRequestException('Invalid claim evidence');
    }
    const requestId = normalizedId(request.requestId, '4');
    const photos: StoredEvidencePhoto[] = [];
    if (uploadIds.length > 0) {
      // Ownership and openness first, so a stranger cannot probe storage.
      const status = await this.claims.getOwnStatus(
        claimId,
        requester.customerIdentityId,
      );
      if (isTerminalClaimStatus(status)) {
        throw new ConflictException(ClaimReason.CLAIM_NOT_OPEN);
      }
      photos.push(...(await this.verifyUploads(claimId, uploadIds)));
    }
    return this.claims.appendEvidence(
      claimId,
      requestId,
      { evidenceNote, photos },
      requester,
    );
  }

  /** AFTER-021. Pending uploads are not stored: the key is derived from the claim and upload id, then HEAD-checked on attach. */
  initiateEvidenceUpload(
    request: InitiateClaimEvidenceUploadRequest,
    requester: ClaimRequester,
  ): Promise<InitiateClaimEvidenceUploadResponse> {
    return this.initiateUpload(request, (claimId) =>
      this.claims.getOwnStatus(claimId, requester.customerIdentityId),
    );
  }

  /** Same validation and key scheme for any caller; `statusOf` proves access and throws 404. */
  async initiateUpload(
    request: InitiateClaimEvidenceUploadRequest,
    statusOf: (claimId: string) => Promise<string>,
    allowedTypes: readonly ClaimStaffEvidenceContentType[] = CLAIM_EVIDENCE_CONTENT_TYPES,
  ): Promise<InitiateClaimEvidenceUploadResponse> {
    const claimId = normalizedId(request.claimId);
    const uploadId = normalizedId(request.requestId, '4');
    const contentType = allowedTypes.find(
      (type) => type === request.contentType,
    );
    if (
      !contentType ||
      !Number.isInteger(request.byteSize) ||
      request.byteSize < 1 ||
      request.byteSize > CLAIM_EVIDENCE_MAX_BYTES
    ) {
      throw new BadRequestException('Invalid evidence upload');
    }
    const status = await statusOf(claimId);
    if (isTerminalClaimStatus(status)) {
      throw new ConflictException(ClaimReason.CLAIM_NOT_OPEN);
    }
    return this.presignEvidenceUpload(
      claimId,
      uploadId,
      contentType,
      request.byteSize,
    );
  }

  private async presignEvidenceUpload(
    claimId: string,
    uploadId: string,
    contentType: ClaimStaffEvidenceContentType,
    byteSize: number,
  ): Promise<InitiateClaimEvidenceUploadResponse> {
    try {
      const presigned = await this.storage.presignPut(
        evidenceObjectKey(claimId, uploadId),
        {
          expiresInSeconds: EVIDENCE_URL_TTL_SECONDS,
          contentType,
          contentLength: byteSize,
        },
      );
      return {
        uploadId,
        uploadUrl: presigned.url,
        uploadHeaders: { 'Content-Type': contentType },
        expiresAt: presigned.expiresAt.toISOString(),
      };
    } catch (error: unknown) {
      this.logger.error(`Evidence presign failed: ${describe(error)}`);
      throw new ServiceUnavailableException(ClaimReason.STORAGE_UNAVAILABLE);
    }
  }

  cancelOwn(request: CancelOwnClaimRequest, requester: ClaimRequester) {
    return this.claims.cancelOwn(
      normalizedId(request.claimId),
      normalizedId(request.requestId, '4'),
      request.reason ? requiredText(request.reason, 500) : undefined,
      requester,
    );
  }

  /** HEAD-checks every upload of a claim. 409 UPLOAD_MISSING, 400 UPLOAD_INVALID. */
  async verifyUploads(
    claimId: string,
    uploadIds: readonly string[],
    allowedTypes: readonly ClaimStaffEvidenceContentType[] = CLAIM_EVIDENCE_CONTENT_TYPES,
  ): Promise<StoredEvidencePhoto[]> {
    const photos: StoredEvidencePhoto[] = [];
    for (const uploadId of uploadIds) {
      const key = evidenceObjectKey(claimId, uploadId);
      const head = await this.head(key);
      if (!head) throw new ConflictException(ClaimReason.UPLOAD_MISSING);
      const contentType = allowedTypes.find(
        (type) => type === head.contentType,
      );
      if (
        !contentType ||
        (head.contentLength !== undefined &&
          head.contentLength > CLAIM_EVIDENCE_MAX_BYTES)
      ) {
        throw new BadRequestException(ClaimReason.UPLOAD_INVALID);
      }
      photos.push(
        await this.evidence.sealUploadedPhoto(
          claimId,
          uploadId,
          key,
          contentType,
        ),
      );
    }
    return photos;
  }

  private async head(key: string) {
    try {
      return await this.storage.headObject(key);
    } catch (error: unknown) {
      this.logger.error(`Evidence HEAD failed: ${describe(error)}`);
      throw new ServiceUnavailableException(ClaimReason.STORAGE_UNAVAILABLE);
    }
  }

  async signedPhoto(photo: StoredEvidencePhoto) {
    try {
      const { url, expiresAt } = await this.storage.presignGet(photo.key, {
        expiresInSeconds: EVIDENCE_URL_TTL_SECONDS,
        contentType: photo.contentType,
      });
      return {
        uploadId: photo.uploadId,
        contentType: photo.contentType,
        url,
        expiresAt: expiresAt.toISOString(),
      };
    } catch (error: unknown) {
      this.logger.error(`Evidence presign failed: ${describe(error)}`);
      throw new ServiceUnavailableException(ClaimReason.STORAGE_UNAVAILABLE);
    }
  }

  listQueue(request: ListClaimTriageQueueRequest) {
    if (
      (request.status !== undefined &&
        !CLAIM_QUEUE_FILTER_STATUSES.includes(request.status)) ||
      (request.claimType !== undefined &&
        !PHYSICAL_CLAIM_TYPES.includes(request.claimType))
    ) {
      throw new BadRequestException('Invalid triage filters');
    }
    return this.claims.listQueue({
      ...checkedPage(request),
      status: request.status,
      claimType: request.claimType,
      slaOverdue: request.slaOverdue,
    });
  }

  async triage(request: TriageClaimRequest, managerId: string) {
    if (!PHYSICAL_CLAIM_TYPES.includes(request.proposedClaimType)) {
      throw new BadRequestException('Invalid initial claim classification');
    }
    const decision = {
      claimId: normalizedId(request.claimId),
      managerId,
      proposedClaimType: request.proposedClaimType,
      reason: requiredText(request.reason, 1000),
      expectedEvidenceRevision: requiredRevision(
        request.expectedEvidenceRevision,
      ),
    };
    const replay = await this.claims.findTriageReplay(decision);
    if (replay) return replay;
    const context = await this.claims.getTriageContext(decision.claimId);
    const proof = await this.handover.executeFullOrderProofForOrder(
      context.orderId,
    );
    if (
      !proof ||
      proof.handoverType !== context.origin.source ||
      proof.handoverId !== context.origin.handoverId ||
      proof.finalConfirmationId !== context.origin.finalConfirmationId ||
      proof.completedAt.toISOString() !== context.origin.handedOverAt ||
      !proof.items.some(
        (item) =>
          item.ringItemId === context.ringItemId &&
          item.ringItemVersionId === context.origin.ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'The original handover does not match the claim',
      );
    }
    return this.claims.triage(
      decision,
      context,
      eligibilityPreview(context.origin.handedOverAt, context.submittedAt),
    );
  }

  private normalizeSubmission(
    request: SubmitOwnClaimRequest,
    submittedAt: Date,
  ): ClaimSubmission {
    if (!PHYSICAL_CLAIM_TYPES.includes(request.claimType)) {
      throw new BadRequestException('Invalid physical claim type');
    }
    let discoveredAt: string | undefined;
    if (request.discoveredAt !== undefined) {
      const value = request.discoveredAt;
      const timestamp = Date.parse(value);
      if (
        !OFFSET_SUFFIX.test(value) ||
        !isISO8601(value, { strict: true, strictSeparator: true }) ||
        !Number.isFinite(timestamp) ||
        timestamp > submittedAt.getTime()
      ) {
        throw new BadRequestException('Invalid issue discovery date');
      }
      discoveredAt = new Date(timestamp).toISOString();
    }
    return {
      requestId: normalizedId(request.requestId, '4'),
      orderId: normalizedId(request.orderId),
      ringItemId: normalizedId(request.ringItemId),
      claimType: request.claimType,
      issueCategory: requiredText(request.issueCategory, 80),
      description: requiredText(request.description, 2000),
      discoveredAt,
      requestedResolution: optionalText(request.requestedResolution, 80),
      evidenceNote: optionalText(request.evidenceNote, 1000),
    };
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
