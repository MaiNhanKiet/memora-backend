import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  CLAIM_DECISIONS,
  type DecideClaimRequest,
  type DecideClaimResponse,
} from '@app/contracts';
import { eligibilityPreview } from '../domain/claim-policy';
import { ClaimReason } from './claim.errors';
import {
  CLAIM_INTAKE_REPOSITORY,
  type ClaimIntakeRepository,
} from './claim-intake.repository';
import { requiredRevision } from './claim-intake.use-cases';

function text(value: string | undefined, limit: number): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || trimmed.length > limit) {
    throw new BadRequestException('Invalid claim decision');
  }
  return trimmed;
}

function uuid(value: string, version?: '4'): string {
  if (!isUUID(value, version)) {
    throw new BadRequestException('Invalid claim identifier');
  }
  return value.toLowerCase();
}

/** AFTER-008. One route for every Manager decision; the claim state machine lives in the domain policy. */
@Injectable()
export class ClaimDecisionUseCase {
  constructor(
    @Inject(CLAIM_INTAKE_REPOSITORY)
    private readonly claims: ClaimIntakeRepository,
  ) {}

  async execute(
    request: DecideClaimRequest,
    managerId: string,
  ): Promise<DecideClaimResponse> {
    if (!CLAIM_DECISIONS.includes(request.decision)) {
      throw new BadRequestException('Invalid claim decision');
    }
    const { decision } = request;
    const policyBasis = request.policyBasis
      ? text(request.policyBasis, 500)
      : undefined;
    const requiredInfo = request.requiredInfo
      ? text(request.requiredInfo, 2000)
      : undefined;
    if (decision === 'REQUEST_INFO' && requiredInfo === undefined) {
      throw new BadRequestException('requiredInfo is required');
    }
    return this.claims.decide(
      {
        claimId: uuid(request.claimId),
        requestId: uuid(request.requestId, '4'),
        managerId,
        expectedEvidenceRevision: requiredRevision(
          request.expectedEvidenceRevision,
        ),
        decision,
        reason: text(request.reason, 2000),
        policyBasis,
        requiredInfo,
      },
      ({ handedOverAt, submittedAt }) => {
        // BR06: every window is measured at the moment the claim was submitted.
        const windows = eligibilityPreview(handedOverAt, submittedAt);
        if (decision === 'WARRANTY' && !windows.withinWarrantyWindow) {
          throw new ConflictException(ClaimReason.WARRANTY_EXPIRED);
        }
        // MF04 5.1: after 7 days a return needs a stated basis (warranty repair failed).
        if (
          decision === 'RETURN' &&
          !windows.withinDirectReturnWindow &&
          policyBasis === undefined
        ) {
          throw new ConflictException(ClaimReason.RETURN_WINDOW_CLOSED);
        }
      },
    );
  }
}
