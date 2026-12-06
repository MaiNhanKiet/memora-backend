import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import {
  CLAIM_EVIDENCE_MAX_UPLOADS,
  CLAIM_QC_DISPOSITIONS,
  CLAIM_QC_RESULTS,
  type ClaimQcChecklist,
  type RecordClaimQcRequest,
} from '@app/contracts';
import { ClaimWorkOrderUseCases } from '../../../production/work-orders/application/claim-work-order.use-cases';
import { claimLockKey } from '../domain/claim-policy';
import { ClaimReason } from './claim.errors';
import {
  ClaimIntakeUseCases,
  normalizedId,
  requiredText,
} from './claim-intake.use-cases';

function checklistMarks(checklist: ClaimQcChecklist | undefined): boolean[] {
  return [
    checklist?.design,
    checklist?.gemstone,
    checklist?.size,
    checklist?.finishing,
    checklist?.safety,
  ] as boolean[];
}

/** AFTER-011: Manager QC of a repaired ring. It only shares the independence rule with Final QC. */
@Injectable()
export class ClaimQcUseCase {
  constructor(
    private readonly production: ClaimWorkOrderUseCases,
    private readonly evidence: ClaimIntakeUseCases,
  ) {}

  async execute(request: RecordClaimQcRequest, reviewerId: string) {
    const claimId = normalizedId(request.claimId);
    const requestId = normalizedId(request.requestId, '4');
    const { result } = request;
    if (!CLAIM_QC_RESULTS.includes(result)) {
      throw new BadRequestException('Invalid claim QC result');
    }
    const marks = checklistMarks(request.checklist);
    if (
      marks.some((value) => typeof value !== 'boolean') ||
      (result === 'PASS') !== marks.every((value) => value)
    ) {
      throw new BadRequestException(
        'Claim QC result must match the completed checklist',
      );
    }
    const notes = request.notes ? requiredText(request.notes, 1000) : undefined;
    const uploadIds = (request.uploadIds ?? []).map((id) =>
      normalizedId(id, '4'),
    );
    if (
      uploadIds.length > CLAIM_EVIDENCE_MAX_UPLOADS ||
      new Set(uploadIds).size !== uploadIds.length
    ) {
      throw new BadRequestException('Invalid claim QC photos');
    }
    if (result === 'FAIL') {
      if (!request.disposition) {
        throw new BadRequestException('A failed claim QC needs a disposition');
      }
      if (!CLAIM_QC_DISPOSITIONS.includes(request.disposition)) {
        throw new BadRequestException(
          'Only the REWORK disposition is supported for claims in this phase',
        );
      }
      if (!notes || uploadIds.length < 1) {
        throw new BadRequestException(
          'A failed claim QC needs notes and at least one photo',
        );
      }
    } else if (request.disposition || uploadIds.length > 0) {
      throw new BadRequestException(
        'Disposition and photos apply to a failed claim QC only',
      );
    }
    const photos = await this.evidence.verifyUploads(claimId, uploadIds);
    return this.production.recordQc(
      {
        claimId,
        requestId,
        reviewerId,
        lockKey: claimLockKey(claimId),
        result,
        checklist: request.checklist,
        notes,
        disposition: request.disposition,
        photos,
      },
      (facts) => {
        if (
          facts.status !== 'RESOLUTION_IN_PROGRESS' ||
          facts.claimType !== 'WARRANTY'
        ) {
          throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
        }
      },
    );
  }
}
