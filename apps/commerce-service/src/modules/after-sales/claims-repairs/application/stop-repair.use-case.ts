import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  type ClaimStaffDetail,
  type ClaimStopRepairRequest,
  type IssuedPartDecision,
} from '@app/contracts';
import { WithdrawnWorkNotices } from '../../../shared/ring-production/withdrawn-work-notices';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import {
  refused,
  requireId,
  requireText,
} from '../../claims-shared/application/claim-input';
import { answerClaim } from '../../claims-shared/application/claim-refusals';
import { ClaimSettings } from '../../claims-shared/application/claim-settings';
import { ClaimViews } from '../../claims-shared/application/claim-views';
import { REPAIRS, type Repairs } from './repairs.port';

/** The repair cannot be done as agreed: the claim waits for another proposal. */
@Injectable()
export class StopRepairUseCase {
  constructor(
    @Inject(REPAIRS) private readonly repairs: Repairs,
    private readonly settings: ClaimSettings,
    private readonly views: ClaimViews,
    private readonly withdrawn: WithdrawnWorkNotices,
    private readonly shortages: ShortageNotices,
  ) {}

  /** The Gateway has checked `claim.manage`. */
  stop(
    request: ClaimStopRepairRequest,
    clock = () => new Date(),
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const { userId } = requireUserActor(parseVerifiedActor(request.actor));
      const { claim, work, shortOrders } = await this.repairs.stop({
        claimId: requireId(request.claimId),
        actorUserId: userId,
        reason: requireText('reason', request.reason),
        issuedParts: readDecisions(request.issuedParts),
        days: await this.settings.days(),
        clock,
      });
      if (work) this.withdrawn.repairStopped(work);
      this.shortages.opened(shortOrders);
      return this.views.forStaff(claim, clock());
    });
  }
}

/** In one order, so the same decisions are the same request. */
function readDecisions(
  decisions: readonly IssuedPartDecision[] = [],
): IssuedPartDecision[] {
  const ids = new Set(decisions.map(({ allocationId }) => allocationId));
  const isReadable = decisions.every(
    ({ allocationId, action }) =>
      isUUID(allocationId) && (action === 'RETURN' || action === 'SCRAP'),
  );
  if (!isReadable || ids.size !== decisions.length) {
    throw refused('issuedParts', 'mỗi vật tư một lần, RETURN hoặc SCRAP');
  }
  return decisions
    .map(({ allocationId, action }) => ({
      allocationId: allocationId.toLowerCase(),
      action,
    }))
    .toSorted((a, b) => a.allocationId.localeCompare(b.allocationId));
}
