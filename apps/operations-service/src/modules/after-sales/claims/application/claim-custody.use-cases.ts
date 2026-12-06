import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  CLAIM_CUSTODY_TARGETS,
  CLAIM_EVIDENCE_MAX_UPLOADS,
  type ClaimTimeline,
  type InitiateClaimEvidenceUploadRequest,
  type RecordClaimCustodyEventRequest,
  type RecordClaimIntakeRequest,
} from '@app/contracts';
import { isTerminalClaimStatus } from '../domain/claim-policy';
import { ClaimReason } from './claim.errors';
import {
  CLAIM_CUSTODY_REPOSITORY,
  type ClaimCustodyRepository,
} from './claim-custody.repository';
import {
  ClaimIntakeUseCases,
  normalizedId,
  requiredText,
} from './claim-intake.use-cases';

function optionalText(value: string | undefined, limit: number) {
  return value ? requiredText(value, limit) : undefined;
}

/** Staff side of the chain of custody: AFTER-006 intake, AFTER-009 transfers, AFTER-013 timeline. */
@Injectable()
export class ClaimCustodyUseCases {
  constructor(
    @Inject(CLAIM_CUSTODY_REPOSITORY)
    private readonly custody: ClaimCustodyRepository,
    private readonly evidence: ClaimIntakeUseCases,
  ) {}

  /** Staff variant of AFTER-021: same key scheme and validation, access checked as "claim exists and is open". */
  initiateEvidenceUpload(request: InitiateClaimEvidenceUploadRequest) {
    return this.evidence.initiateUpload(request, (claimId) =>
      this.custody.getStatus(claimId),
    );
  }

  async recordIntake(request: RecordClaimIntakeRequest, staffUserId: string) {
    const claimId = normalizedId(request.claimId);
    const requestId = normalizedId(request.requestId, '4');
    const conditionNote = requiredText(request.conditionNote, 1000);
    const identityCheckNote = requiredText(request.identityCheckNote, 500);
    const stoneCertificateRef = optionalText(request.stoneCertificateRef, 100);
    const uploadIds = (request.uploadIds ?? []).map((id) =>
      normalizedId(id, '4'),
    );
    if (
      uploadIds.length < 1 ||
      uploadIds.length > CLAIM_EVIDENCE_MAX_UPLOADS ||
      new Set(uploadIds).size !== uploadIds.length
    ) {
      throw new BadRequestException('Invalid intake photos');
    }
    // The claim must exist and be open before storage is probed.
    const status = await this.custody.getStatus(claimId);
    if (isTerminalClaimStatus(status)) {
      throw new ConflictException(ClaimReason.CLAIM_NOT_READY_FOR_INTAKE);
    }
    const photos = await this.evidence.verifyUploads(claimId, uploadIds);
    return this.custody.recordIntake({
      claimId,
      requestId,
      staffUserId,
      conditionNote,
      identityCheckNote,
      stoneCertificateRef,
      photos,
    });
  }

  recordCustodyEvent(
    request: RecordClaimCustodyEventRequest,
    staffUserId: string,
  ) {
    if (
      !request.toHolderType ||
      !CLAIM_CUSTODY_TARGETS.includes(request.toHolderType)
    ) {
      throw new BadRequestException('Invalid custody target');
    }
    const toJeweler = request.toHolderType === 'JEWELER';
    const toHolderUserId = request.toHolderUserId;
    const workOrderId = request.workOrderId;
    if (
      (toJeweler && (!toHolderUserId || !workOrderId)) ||
      (!toJeweler && toHolderUserId) ||
      (toHolderUserId && !isUUID(toHolderUserId)) ||
      (workOrderId && !isUUID(workOrderId))
    ) {
      throw new BadRequestException('Invalid custody transfer');
    }
    return this.custody.recordCustody({
      claimId: normalizedId(request.claimId),
      requestId: normalizedId(request.requestId, '4'),
      staffUserId,
      toHolderType: request.toHolderType,
      toHolderUserId: toHolderUserId?.toLowerCase(),
      workOrderId: workOrderId?.toLowerCase(),
      conditionNote: optionalText(request.conditionNote, 1000),
      location: optionalText(request.location, 150),
    });
  }

  /** AFTER-013. Photos are presigned for 300 s; the Gateway adds `no-store`. */
  async timeline(claimId: string): Promise<ClaimTimeline> {
    const stored = await this.custody.readTimeline(normalizedId(claimId));
    const events = await Promise.all(
      stored.events.map(async ({ photos, ...event }) => ({
        ...event,
        photos: await Promise.all(
          photos.map((photo) => this.evidence.signedPhoto(photo)),
        ),
      })),
    );
    return { ...stored, events };
  }
}
