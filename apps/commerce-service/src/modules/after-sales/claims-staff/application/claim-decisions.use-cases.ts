import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  CLAIM_REASONS,
  CLAIM_RESOLUTIONS,
  CLAIM_TRIAGE_ACTIONS,
  ORDER_REASONS,
  PERMISSIONS,
  type ClaimAnswerRequest,
  type ClaimEscalateRequest,
  type ClaimHandBackRequest,
  type ClaimIntakeRequest,
  type ClaimProposeRequest,
  type ClaimRequest,
  type ClaimResolution,
  type ClaimStaffDetail,
  type ClaimTriageRequest,
  type VerifiedActor,
} from '@app/contracts';
import { StaffPermissions } from '../../../shared/iam-grpc/staff-permissions';
import { Refusal } from '../../../shared/refusal';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import { PickupCodeUseCases } from '../../claims-handover/application/pickup-code.use-cases';
import { StartRepairsUseCase } from '../../claims-repairs/application/start-repairs.use-case';
import {
  readAmount,
  readPictureIds,
  readText,
  refused,
  requireCondition,
  requireId,
  requireOneOf,
  requireText,
} from '../../claims-shared/application/claim-input';
import { ClaimNotices } from '../../claims-shared/application/claim-notices';
import { ClaimPictures } from '../../claims-shared/application/claim-pictures';
import { answerClaim } from '../../claims-shared/application/claim-refusals';
import { ClaimSettings } from '../../claims-shared/application/claim-settings';
import {
  CLAIM_STORE,
  type ClaimStore,
  type StepTools,
} from '../../claims-shared/application/claim-store.port';
import { ClaimViews } from '../../claims-shared/application/claim-views';
import type {
  ClaimChange,
  MoneyBack,
} from '../../claims-shared/domain/claim-change';
import {
  answerProposal,
  confirmPlan,
  escalate,
  handBack,
  propose,
  takeRing,
  triage,
} from '../../claims-shared/domain/claim-decisions';
import {
  handoverOf,
  hasPickupCode,
  proposalRefusal,
  requireExchange,
  requireStep,
  requireStoreFault,
} from '../../claims-shared/domain/claim-steps';
import {
  lostRingMoney,
  requireMoneyBack,
  requireSource,
  type RefundMoney,
} from '../../claims-shared/domain/money-back';
import {
  priceProposal,
  requireOneFee,
} from '../../claims-shared/domain/price-proposal';
import {
  isEscalated,
  type StoredClaim,
} from '../../claims-shared/domain/stored-claim';
import { readPlan, type WantedRefund } from './proposal-input';

type Clock = () => Date;
type Decide = (
  claim: StoredClaim,
  tools: StepTools,
) => ClaimChange | Promise<ClaimChange>;

const now: Clock = () => new Date();
/** They cost the shop a ring or its price (AFT-14). */
const FOR_MANAGER: ReadonlySet<ClaimResolution> = new Set([
  'EXCHANGE',
  'REFUND',
]);

/** The steps of the staff, A8 to A14. The Gateway has checked `claim.intake`. */
@Injectable()
export class ClaimDecisionsUseCases {
  constructor(
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    private readonly permissions: StaffPermissions,
    private readonly settings: ClaimSettings,
    private readonly pictures: ClaimPictures,
    private readonly views: ClaimViews,
    private readonly notices: ClaimNotices,
    private readonly repairs: StartRepairsUseCase,
    private readonly codes: PickupCodeUseCases,
    private readonly shortages: ShortageNotices,
  ) {}

  triage(request: ClaimTriageRequest, clock = now): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const action = requireOneOf(
        'action',
        request.action,
        CLAIM_TRIAGE_ACTIONS,
      );
      const note = requireText('note', request.note);
      const { claim, isNew } = await this.decide(
        request,
        ['TRIAGE', action, note],
        clock,
        (found) => triage(found, action, note),
      );
      if (isNew) {
        switch (action) {
          case 'ASK_INFO':
            this.notices.actionNeeded(claim, 'ADD_INFO');
            break;
          case 'ASK_RING':
            this.notices.actionNeeded(claim, 'BRING_RING');
            break;
          case 'REJECT':
            this.notices.rejected(claim);
            break;
        }
      }
      return this.views.forStaff(claim, clock());
    });
  }

  /** Not a decision: also the staff take the ring of an escalated claim. */
  takeRing(
    request: ClaimIntakeRequest,
    clock = now,
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const byUserId = staffOf(request.actor);
      const claimId = requireId(request.claimId);
      const condition = requireCondition(request.intake, '');
      const pictureIds = readPictureIds(request.evidenceAssetIds);
      await this.pictures.require(pictureIds, byUserId);
      const days = await this.settings.days();
      const { claim } = await this.claims.change(
        {
          claimId,
          actorUserId: byUserId,
          request: ['TAKE_RING', condition, pictureIds],
          clock,
        },
        (found, { now: at }) =>
          takeRing(found, { condition, byUserId, pictureIds }, days, at),
      );
      return this.views.forStaff(claim, clock());
    });
  }

  propose(
    request: ClaimProposeRequest,
    clock = now,
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const resolution = requireOneOf(
        'resolution',
        request.resolution,
        CLAIM_RESOLUTIONS,
      );
      const note = requireText('note', request.note);
      const { services, days, isStoreFault, refund } = readPlan(
        resolution,
        request,
      );
      const isAgreed = request.customerAgreed === true;
      const [serviceWarrantyDays, directReturnDays, holidays] =
        await Promise.all([
          this.settings.serviceWarrantyDays(),
          this.settings.directReturnDays(),
          this.settings.holidays(),
        ]);
      const changed = await this.decide(
        request,
        [
          'PROPOSE',
          resolution,
          note,
          services,
          isAgreed,
          // Only when there are any: the same repair as before is the same request.
          ...(days === undefined ? [] : [days]),
          ...(isStoreFault ? ['STORE_FAULT'] : []),
          ...(refund
            ? [
                String(refund.amountVnd ?? ''),
                refund.sourcePaymentId,
                refund.isNotRepairable,
              ]
            : []),
        ],
        clock,
        async (found, { now: at, offers, refundMoney }) => {
          // Before the prices: a step that is too late has no other reason.
          requireStep('PROPOSE', found);
          const refusal = proposalRefusal(found, resolution, isAgreed);
          if (refusal) throw new Refusal(refusal);
          requireStoreFault(found, isStoreFault === true);
          const moneyBack =
            refund &&
            toMoneyBack(found, refund, await refundMoney(), directReturnDays);
          if (resolution === 'EXCHANGE') {
            requireExchange(
              found,
              await offers(serviceWarrantyDays),
              isStoreFault === true,
            );
          }
          const lines =
            resolution === 'REPAIR'
              ? priceProposal(
                  services,
                  await offers(serviceWarrantyDays),
                  found.createdAt,
                )
              : [];
          requireOneFee(found, lines);
          return propose(
            found,
            {
              resolution,
              note,
              lines,
              days,
              isStoreFault,
              refund: moneyBack,
            },
            isAgreed,
            at,
          );
        },
        { isForManager: FOR_MANAGER.has(resolution) },
      );
      if (changed.isNew && !isAgreed) {
        this.notices.proposed(changed.claim, holidays);
      }
      return this.showStarted(changed, clock);
    });
  }

  /** What the customer said in the store. */
  recordAnswer(
    request: ClaimAnswerRequest,
    clock = now,
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const accepted = request.accepted === true;
      const note = requireText('note', request.note);
      const expectedAmountVnd = readAmount(
        'expectedAmountVnd',
        request.expectedAmountVnd,
      );
      if (accepted && expectedAmountVnd === undefined) {
        throw refused('expectedAmountVnd', 'cần có khi khách đồng ý');
      }
      const days = await this.settings.days();
      const changed = await this.decide(
        request,
        ['RECORD_ANSWER', accepted, String(expectedAmountVnd), note],
        clock,
        (found, { now: at }) =>
          answerProposal(
            found,
            accepted && expectedAmountVnd !== undefined
              ? { accepted, expectedAmountVnd, note, at: 'STORE' }
              : { accepted: false, days, note, at: 'STORE' },
            at,
          ),
      );
      return this.showStarted(changed, clock);
    });
  }

  confirmPlan(request: ClaimRequest, clock = now): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const changed = await this.decide(
        request,
        ['CONFIRM_PLAN'],
        clock,
        confirmPlan,
      );
      return this.showStarted(changed, clock);
    });
  }

  escalate(
    request: ClaimEscalateRequest,
    clock = now,
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      const actorUserId = staffOf(request.actor);
      const claimId = requireId(request.claimId);
      const reason = requireText('reason', request.reason);
      const { claim, isNew } = await this.claims.change(
        { claimId, actorUserId, request: ['ESCALATE', reason], clock },
        (found) => escalate(found, reason),
      );
      if (isNew) this.notices.escalated(claim);
      return this.views.forStaff(claim, clock());
    });
  }

  handBack(
    request: ClaimHandBackRequest,
    clock = now,
  ): Promise<ClaimStaffDetail> {
    return answerClaim(async () => {
      if (request.ringChecked !== true) {
        throw refused('ringChecked', 'cần kiểm tra nhẫn cùng khách trước');
      }
      const note = readText('note', request.note);
      const { code } = request;
      let isCodeTaken = false;
      const { claim, isNew } = await this.decide(
        request,
        // Not the code itself: this is kept.
        ['HAND_BACK', note, Boolean(code)],
        clock,
        (found) => handBack(found, note, isCodeTaken),
        {
          prepare: async (found, byUserId) => {
            if (!hasPickupCode(handoverOf(found))) return;
            await this.codes.take(found, code, byUserId);
            isCodeTaken = true;
          },
        },
      );
      if (isNew) this.notices.closed(claim);
      return this.views.forStaff(claim, clock());
    });
  }

  /** After a step that can have started the plan. */
  private async showStarted(
    { claim, isNew, shortOrders }: Awaited<ReturnType<ClaimStore['change']>>,
    clock: Clock,
  ): Promise<ClaimStaffDetail> {
    this.shortages.opened(shortOrders);
    if (isNew && claim.status === 'REFUND_PENDING') {
      this.notices.refundToSend(claim);
    }
    return this.views.forStaff(await this.repairs.after(claim, clock), clock());
  }

  /**
   * After an escalation only a Manager decides, and always when it is `isForManager`. IAM is asked before the
   * claim is locked, and so is what `prepare` asks for; it runs only for somebody who may decide.
   */
  private async decide(
    { actor, claimId }: ClaimRequest,
    request: readonly unknown[],
    clock: Clock,
    decide: Decide,
    {
      isForManager = false,
      prepare,
    }: {
      readonly isForManager?: boolean;
      readonly prepare?: (
        claim: StoredClaim,
        actorUserId: string,
      ) => Promise<void>;
    } = {},
  ): ReturnType<ClaimStore['change']> {
    const actorUserId = staffOf(actor);
    const id = requireId(claimId);
    const isManager = await this.permissions.has(
      actorUserId,
      PERMISSIONS.CLAIM_MANAGE,
    );
    const requireRight = (found: StoredClaim) => {
      if (!isManager && (isForManager || isEscalated(found))) {
        throw new Refusal(CLAIM_REASONS.NEEDS_MANAGER);
      }
    };
    if (prepare) {
      const found = await this.claims.find({ claimId: id });
      if (!found) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
      requireRight(found);
      await prepare(found, actorUserId);
    }
    return this.claims.change(
      { claimId: id, actorUserId, request, clock },
      (found, tools) => {
        requireRight(found);
        return decide(found, tools);
      },
    );
  }
}

/** Refused when it cannot go back. Without an amount it is all of it. */
function toMoneyBack(
  claim: StoredClaim,
  { amountVnd, ...wanted }: WantedRefund,
  money: RefundMoney,
  directReturnDays: number,
): MoneyBack {
  if (amountVnd !== undefined) {
    const refund = { ...wanted, amountVnd };
    requireMoneyBack(claim, refund, money, directReturnDays);
    return refund;
  }
  requireSource(wanted.sourcePaymentId, money.sourcePaymentIds);
  if (money.mostVnd === 0n) {
    throw new Refusal(ORDER_REASONS.REFUND_TOO_MUCH);
  }
  return { ...wanted, ...lostRingMoney(claim, money) };
}

function staffOf(actor: VerifiedActor): string {
  return requireUserActor(parseVerifiedActor(actor)).userId;
}
