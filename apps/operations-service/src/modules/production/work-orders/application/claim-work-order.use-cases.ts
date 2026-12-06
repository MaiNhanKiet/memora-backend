import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  CLAIM_WORK_ORDER_REPOSITORY,
  type ClaimQcFacts,
  type ClaimQcInput,
  type ClaimRepairFacts,
  type ClaimRepairInput,
  type ClaimWorkOrderRepository,
} from './claim-work-order.repository';

/** Production side of AFTER-010. The after-sales use case supplies the claim rules. */
@Injectable()
export class ClaimWorkOrderUseCases {
  constructor(
    @Inject(CLAIM_WORK_ORDER_REPOSITORY)
    private readonly claimWork: ClaimWorkOrderRepository,
  ) {}

  planRepair(
    input: ClaimRepairInput,
    rules: (facts: ClaimRepairFacts) => void,
  ) {
    const reason = input.reason?.trim();
    if (
      ![input.claimId, input.requestId, input.routeId, input.managerId].every(
        (id) => isUUID(id),
      ) ||
      !reason ||
      reason.length > 1000
    ) {
      throw new BadRequestException('Invalid claim repair');
    }
    return this.claimWork.planClaimRepair({ ...input, reason }, rules);
  }

  recordQc(input: ClaimQcInput, rules: (facts: ClaimQcFacts) => void) {
    return this.claimWork.recordClaimQc(input, rules);
  }
}
