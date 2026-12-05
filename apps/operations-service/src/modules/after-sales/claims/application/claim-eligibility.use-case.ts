import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import type { ClaimEligibility } from '@app/contracts';
import {
  PLAN_PERIOD_LIMIT,
  eligibilityPreview,
  planPeriodAt,
} from '../domain/claim-policy';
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
  ) {}

  async execute(
    claimId: string,
    ownerCustomerIdentityId: string | undefined,
  ): Promise<ClaimEligibility> {
    if (!isUUID(claimId)) {
      throw new BadRequestException('Invalid claim identifier');
    }
    const input = await this.claims.getEligibilityInput(
      claimId.toLowerCase(),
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
    const { plan } = input;
    if (!plan) return result;
    const submitted = Date.parse(input.submittedAt);
    const starts =
      plan.startsAt === undefined ? undefined : Date.parse(plan.startsAt);
    if (starts === undefined) {
      // A plan that was never started cannot be used.
      return {
        ...result,
        plan: {
          planCode: plan.planCode,
          status: plan.status,
          endsAt: plan.endsAt,
          usableAtSubmission: false,
        },
      };
    }
    const period = planPeriodAt(starts, submitted);
    const used = await this.claims.countClosedPlanClaims(
      plan.id,
      new Date(period.startsAt),
      new Date(period.endsAt),
    );
    const endsAt =
      plan.endsAt === undefined ? undefined : Date.parse(plan.endsAt);
    return {
      ...result,
      plan: {
        planCode: plan.planCode,
        status: plan.status,
        endsAt: plan.endsAt,
        currentPeriod: {
          startsAt: new Date(period.startsAt).toISOString(),
          endsAt: new Date(period.endsAt).toISOString(),
          used,
          limit: PLAN_PERIOD_LIMIT,
        },
        usableAtSubmission:
          plan.status === 'ACTIVE' &&
          submitted >= starts &&
          (endsAt === undefined || submitted <= endsAt) &&
          used < PLAN_PERIOD_LIMIT,
      },
    };
  }
}
