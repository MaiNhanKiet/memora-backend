import { ConflictException, Injectable } from '@nestjs/common';
import type { StartClaimRepairRequest } from '@app/contracts';
import { ClaimWorkOrderUseCases } from '../../../production/work-orders/application/claim-work-order.use-cases';
import {
  claimLockKey,
  currentHolder,
  isOpenClaimWork,
} from '../domain/claim-policy';
import { ClaimReason } from './claim.errors';
import { normalizedId, requiredText } from './claim-intake.use-cases';

/** AFTER-010: the Manager opens a repair Work Order for a warranty claim whose ring is in the Store. */
@Injectable()
export class ClaimRepairUseCase {
  constructor(private readonly production: ClaimWorkOrderUseCases) {}

  execute(request: StartClaimRepairRequest, managerId: string) {
    const claimId = normalizedId(request.claimId);
    return this.production.planRepair(
      {
        claimId,
        requestId: normalizedId(request.requestId, '4'),
        routeId: normalizedId(request.routeId),
        reason: requiredText(request.reason, 1000),
        managerId,
        lockKey: claimLockKey(claimId),
      },
      (facts) => {
        if (
          facts.status !== 'RESOLUTION_IN_PROGRESS' ||
          facts.claimType !== 'WARRANTY' ||
          currentHolder(facts.latestHolderType) !== 'STORE'
        ) {
          throw new ConflictException(ClaimReason.CLAIM_NOT_READY_FOR_REPAIR);
        }
        if (
          facts.claimWorkOrders.some((work) =>
            isOpenClaimWork(work.status, work.attemptStatus),
          )
        ) {
          throw new ConflictException(ClaimReason.OPEN_CLAIM_WORK_ORDER_EXISTS);
        }
      },
    );
  }
}
