import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  CLAIM_REASONS,
  type ClaimPickupCode,
  type ClaimPickupCodeCheckRequest,
  type ClaimRequest,
  type ClaimStaffDetail,
} from '@app/contracts';
import {
  readPickupCode,
  showPickupCode,
} from '../../../shared/pickup-codes/pickup-code';
import type {
  CodeAnswer,
  PickupCodes,
} from '../../../shared/pickup-codes/pickup-codes.port';
import { Refusal } from '../../../shared/refusal';
import { requireId } from '../../claims-shared/application/claim-input';
import { answerClaim } from '../../claims-shared/application/claim-refusals';
import { ClaimSettings } from '../../claims-shared/application/claim-settings';
import {
  CLAIM_STORE,
  type ClaimStore,
} from '../../claims-shared/application/claim-store.port';
import { ClaimViews } from '../../claims-shared/application/claim-views';
import { requireClaimant } from '../../claims-shared/application/claimant';
import {
  handoverOf,
  hasPickupCode,
  isFeeOpen,
  requireRequester,
} from '../../claims-shared/domain/claim-steps';
import type { StoredClaim } from '../../claims-shared/domain/stored-claim';

export const CLAIM_PICKUP_CODES = Symbol('CLAIM_PICKUP_CODES');

/** Whoever shows the code of a claim gets its ring. The code is only ever given to the requester. */
@Injectable()
export class PickupCodeUseCases {
  constructor(
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    @Inject(CLAIM_PICKUP_CODES) private readonly codes: PickupCodes,
    private readonly settings: ClaimSettings,
    private readonly views: ClaimViews,
  ) {}

  show(
    request: ClaimRequest,
    clock = () => new Date(),
  ): Promise<ClaimPickupCode> {
    return this.give(request, clock, 'show');
  }

  renew(
    request: ClaimRequest,
    clock = () => new Date(),
  ): Promise<ClaimPickupCode> {
    return this.give(request, clock, 'renew');
  }

  /** Changes nothing. The Gateway has checked `claim.intake`. */
  check(
    { actor, code }: ClaimPickupCodeCheckRequest,
    clock = () => new Date(),
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const { userId } = requireUserActor(parseVerifiedActor(actor));
      const claimId = requireFound(
        await this.codes.check(readPickupCode(code), userId),
      );
      const claim = await this.claims.find({ claimId });
      if (!claim) throw new Refusal(CLAIM_REASONS.PICKUP_CODE_INVALID);
      return this.views.forStaff(claim, clock());
    });
  }

  /**
   * Uses the code up. Before the claim is locked: when the hand-over is not saved afterwards, the page of the
   * customer makes a new code.
   */
  async take(
    claim: StoredClaim,
    code: string | undefined,
    staffUserId: string,
  ): Promise<void> {
    if (!code) throw new Refusal(CLAIM_REASONS.PICKUP_CODE_REQUIRED);
    requireFound(
      await this.codes.take(claim.id, readPickupCode(code), staffUserId),
    );
  }

  private give(
    { actor, claimId }: ClaimRequest,
    clock: () => Date,
    how: 'show' | 'renew',
  ): Promise<ClaimPickupCode> {
    return answerClaim(async () => {
      const { userId } = requireClaimant(actor);
      const claim = await this.claims.find({
        claimId: requireId(claimId),
        claimantId: userId,
      });
      if (!claim) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
      requireRequester(claim, userId);
      const handover = handoverOf(claim);
      if (isFeeOpen(handover)) throw new Refusal(CLAIM_REASONS.FEE_NOT_PAID);
      if (!hasPickupCode(handover)) {
        throw new Refusal(CLAIM_REASONS.NO_PICKUP_CODE);
      }
      const days = await this.settings.pickupCodeDays();
      const { code, expiresAt } = await this.codes[how](
        claim.id,
        days,
        clock(),
      );
      return {
        code: showPickupCode(code),
        expiresAt: expiresAt.toISOString(),
      };
    });
  }
}

function requireFound(answer: CodeAnswer): string {
  switch (answer.kind) {
    case 'FOUND':
      return answer.id;
    case 'WRONG':
      throw new Refusal(CLAIM_REASONS.PICKUP_CODE_INVALID);
    case 'LOCKED':
      throw new Refusal(CLAIM_REASONS.PICKUP_CODE_LOCKED);
  }
}
