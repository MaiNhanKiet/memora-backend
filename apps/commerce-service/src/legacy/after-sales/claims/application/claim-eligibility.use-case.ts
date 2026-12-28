import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import type { ClaimEligibility } from '@app/contracts';
import { MaintenanceUseCases } from '../../maintenance/application/maintenance.use-cases';
import { eligibilityPreview } from '../domain/claim-policy';
import {
  CLAIM_INTAKE_REPOSITORY,
  type ClaimIntakeRepository,
} from './claim-intake.repository';

/** AFTER-014 (owner) and AFTER-022 (Manager). Every window is measured at `submitted_at` (BR06). */
@Injectable()
export class ClaimEligibilityUseCase {
  constructor(
    @Inject(CLAIM_INTAKE_REPOSITORY)
    private readonly claims: ClaimIntakeRepository,
    private readonly maintenance: MaintenanceUseCases,
  ) {}

  async execute(
    claimId: string,
    ownerCustomerIdentityId: string | undefined,
  ): Promise<ClaimEligibility> {
    if (!isUUID(claimId)) {
      throw new BadRequestException('Invalid claim identifier');
    }
    const id = claimId.toLowerCase();
    // Owner or Manager scope is checked here (404 otherwise) before the plan is read.
    const input = await this.claims.getEligibilityInput(
      id,
      ownerCustomerIdentityId,
    );
    const windows = eligibilityPreview(input.handedOverAt, input.submittedAt);
    const result: ClaimEligibility = {
      handedOverAt: input.handedOverAt,
      warranty: {
        until: windows.warrantyUntil,
        coveredAtSubmission: windows.withinWarrantyWindow,
      },
      directReturn: {
        until: windows.directReturnUntil,
        openAtSubmission: windows.withinDirectReturnWindow,
      },
    };
    // C5: the same plan, cycle and ledger as the Manager's plan approval.
    const usage = await this.maintenance.getAuthorizedClaimEligibility(id);
    if (!usage.plan) return result;
    return {
      ...result,
      plan: {
        planCode: usage.plan.planCode,
        status: usage.plan.status,
        endsAt: usage.plan.endsAt,
        currentPeriod:
          usage.periodStartsAt && usage.periodEndsAt
            ? {
                startsAt: usage.periodStartsAt,
                endsAt: usage.periodEndsAt,
                // Uses taken in the cycle: closed plan claims plus approved open ones.
                used: usage.used + usage.reserved,
                limit: usage.maxBenefits,
              }
            : undefined,
        usableAtSubmission: usage.eligible,
      },
    };
  }
}
