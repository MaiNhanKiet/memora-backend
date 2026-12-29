import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type { ClaimPaymentRequest, DepositPayment } from '@app/contracts';
import {
  CLAIM_FEES,
  type ClaimFees,
} from '../../../shared/orders/claim-fees.port';
import { requireId } from '../../claims-shared/application/claim-input';
import { answerClaim } from '../../claims-shared/application/claim-refusals';
import { requireClaimant } from '../../claims-shared/application/claimant';

/** The fee of a claim is paid with one QR, on the page of the customer and at the counter. */
@Injectable()
export class ClaimPaymentsUseCases {
  constructor(@Inject(CLAIM_FEES) private readonly fees: ClaimFees) {}

  openOwn(request: ClaimPaymentRequest): Promise<DepositPayment> {
    return answerClaim(async () => {
      const { userId } = requireClaimant(request.actor);
      return this.fees.open({
        ...toOpen(request),
        requesterId: userId,
        actorUserId: userId,
      });
    });
  }

  /** The Gateway has checked `claim.intake`. */
  openAtCounter(request: ClaimPaymentRequest): Promise<DepositPayment> {
    return answerClaim(async () => {
      const { userId } = requireUserActor(parseVerifiedActor(request.actor));
      return this.fees.open({ ...toOpen(request), actorUserId: userId });
    });
  }
}

function toOpen({ claimId, returnUrl, cancelUrl }: ClaimPaymentRequest) {
  return { claimId: requireId(claimId), returnUrl, cancelUrl };
}
