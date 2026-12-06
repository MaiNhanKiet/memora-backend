import { Inject, Injectable } from '@nestjs/common';
import {
  CLAIM_STAFF_EVIDENCE_CONTENT_TYPES,
  type ClaimTimeline,
  type InitiateClaimEvidenceUploadRequest,
} from '@app/contracts';
import {
  CLAIM_CUSTODY_REPOSITORY,
  type ClaimCustodyRepository,
} from './claim-custody.repository';
import { ClaimIntakeUseCases, normalizedId } from './claim-intake.use-cases';

/** Staff side of the chain of custody: AFTER-006 evidence uploads and AFTER-013 timeline. */
@Injectable()
export class ClaimCustodyUseCases {
  constructor(
    @Inject(CLAIM_CUSTODY_REPOSITORY)
    private readonly custody: ClaimCustodyRepository,
    private readonly evidence: ClaimIntakeUseCases,
  ) {}

  /** Staff variant of AFTER-021: same key scheme and validation, access checked as "claim exists and is open". */
  initiateEvidenceUpload(request: InitiateClaimEvidenceUploadRequest) {
    return this.evidence.initiateUpload(
      request,
      (claimId) => this.custody.getStatus(claimId),
      CLAIM_STAFF_EVIDENCE_CONTENT_TYPES,
    );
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
