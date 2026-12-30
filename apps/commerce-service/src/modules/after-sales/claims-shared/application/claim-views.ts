import { Inject, Injectable } from '@nestjs/common';
import {
  CLAIM_RESOLUTIONS,
  type ClaimDetail,
  type ClaimProposal,
  type ClaimServiceOption,
  type ClaimStaffDetail,
} from '@app/contracts';
import { workingDayAfter } from '../../../shared/claims/working-days';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import type { IssuedPart } from '../../../shared/stock-levels/issued-parts';
import { vietnamDate } from '../../../shared/vietnam-day';
import { amountOfProposal, daysOf } from '../domain/claim-change';
import {
  canDo,
  exchangeOf,
  handoverOf,
  isOverdue,
  isReadyToStart,
  needsPickupCode,
  proposalRefusal,
  staffActions,
  startBlockOf,
} from '../domain/claim-steps';
import {
  directReturnUntil,
  lostRingMoney,
  returnOf,
  type RefundMoney,
} from '../domain/money-back';
import { readProposalJson } from '../domain/proposal-json';
import {
  coveragesOf,
  isUnderWarranty,
  type OfferedService,
  type RepairOffers,
} from '../domain/repair-offers';
import { CLAIM_ACTION, lastOf, type StoredClaim } from '../domain/stored-claim';
import { ClaimPictures } from './claim-pictures';
import { ClaimSettings } from './claim-settings';
import { CLAIM_STORE, type ClaimStore } from './claim-store.port';
import {
  textOf,
  toClaimedRing,
  toClaimLine,
  toDetail,
  toPerson,
  withParts,
  type ClaimViewer,
} from './claim-view';

/** A claim with its files and what can be done with it now. */
@Injectable()
export class ClaimViews {
  constructor(
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    private readonly settings: ClaimSettings,
    private readonly pictures: ClaimPictures,
    private readonly files: AssetFiles,
  ) {}

  /** For its requester, or for the buyer of the ring. */
  forClaimant(
    claim: StoredClaim,
    userId: string,
    now: Date,
  ): Promise<ClaimDetail> {
    const viewer = {
      isRequester: claim.requester.userId === userId,
      isOwner: claim.ring.owner.userId === userId,
    };
    return this.detail(claim, viewer, now);
  }

  async forStaff(claim: StoredClaim, now: Date): Promise<ClaimStaffDetail> {
    const isOpenToProposals = canDo('PROPOSE', claim);
    const [detail, offers, issuedParts, money, returnDays] = await Promise.all([
      this.detail(claim, { isRequester: true, isOwner: true }, now),
      this.settings
        .serviceWarrantyDays()
        .then((serviceWarrantyDays) =>
          this.claims.offers(claim.ring, { now, serviceWarrantyDays }),
        ),
      claim.work && canDo('STOP_REPAIR', claim)
        ? this.claims.issuedParts(claim)
        : ([] as IssuedPart[]),
      isOpenToProposals ? this.claims.refundMoney(claim.ring) : undefined,
      isOpenToProposals ? this.settings.directReturnDays() : 0,
    ]);
    const { requester, ring, received } = claim;
    const escalation = lastOf(claim, CLAIM_ACTION.ESCALATED);
    const canRepair =
      isOpenToProposals && !proposalRefusal(claim, 'REPAIR', false);
    return {
      claim: {
        ...detail,
        proposal:
          detail.proposal && withParts(detail.proposal, claim, offers.stones),
      },
      ringItemId: ring.id,
      currentSerialNo:
        ring.serialNo === claim.serialNo ? undefined : ring.serialNo,
      requester: toPerson(requester),
      owner: toPerson(ring.owner),
      relation:
        requester.userId === ring.owner.userId ? undefined : claim.relation,
      receivedAt: received?.at.toISOString(),
      receivedCondition: received?.condition,
      receivedBy: received?.by,
      dueAt: claim.dueAt?.toISOString(),
      overdue: isOverdue(claim, now),
      escalation: escalation && {
        reason: textOf(escalation.changes.reason) ?? '',
        at: escalation.at.toISOString(),
        by: escalation.actor?.fullName,
      },
      readyToStart: isReadyToStart(claim),
      staffActions: staffActions(claim),
      needsPickupCode:
        canDo('HAND_BACK', claim) && needsPickupCode(handoverOf(claim)),
      underWarranty: isUnderWarranty(offers, claim.createdAt),
      ...(money && toPossiblePlans(claim, offers, money, returnDays)),
      refund: toRefund(claim),
      ...(canRepair && {
        services: toServiceOptions(offers, claim.createdAt),
        metal: offers.metal && {
          materialName: offers.metal.name,
          pricePerGramVnd: offers.metal.pricePerGramVnd?.toString(),
        },
        stones: offers.stones.map(({ priceVnd, ...stone }) => ({
          ...stone,
          priceVnd: priceVnd?.toString(),
        })),
      }),
      lastProposal: lastProposal(claim, offers),
      startBlockedBy: startBlockOf(claim),
      workOrder: claim.work && {
        workOrderId: claim.work.id,
        workOrderCode: claim.work.code,
        status: claim.work.status,
        jewelerName: claim.work.jewelerName,
        dueDate: claim.work.dueDate,
        issuedParts: issuedParts.map((part) => ({
          allocationId: part.id,
          name: part.name,
          positionCode: part.positionCode,
          quantity: part.quantity,
          lotCode: part.lotCode,
        })),
      },
    };
  }

  private async detail(
    claim: StoredClaim,
    viewer: ClaimViewer,
    now: Date,
  ): Promise<ClaimDetail> {
    const links = new AssetLinks();
    const ring = toClaimedRing(
      claim.ring,
      claim.serialNo,
      viewer.isOwner,
      links,
    );
    const [pictures, expectedDate] = await Promise.all([
      this.pictures.links(claim.pictureIds),
      this.expectedDate(claim, now),
      this.files.attachPrivateUrls(links.all),
    ]);
    return toDetail(claim, { ring, pictures, expectedDate, viewer });
  }

  /** The day of the work order, or as if the work began today. Without the ring nobody knows. */
  private async expectedDate(
    claim: StoredClaim,
    now: Date,
  ): Promise<string | undefined> {
    const { status, received, resolution, work } = claim;
    if (status === 'IN_PROCESS') return work?.dueDate;
    const isWaiting =
      status === 'WAITING_CONFIRMATION' || status === 'UNDER_REVIEW';
    if (!isWaiting || !received || !resolution) return undefined;
    // Nobody works for a refund: a Manager sends it.
    if (resolution === 'REFUND') return undefined;
    try {
      const holidays = await this.settings.holidays();
      return workingDayAfter(vietnamDate(now), daysOf(claim), holidays);
    } catch {
      // Logged by the settings. The claim is worth showing without it.
      return undefined;
    }
  }
}

/** The active ones, with what may pay for them in a claim that was sent at `sentAt`. */
export function toServiceOptions(
  offers: Pick<RepairOffers, 'services' | 'warrantyUntil'>,
  sentAt: Date,
): ClaimServiceOption[] {
  return offers.services
    .filter(({ isActive }) => isActive)
    .map((service: OfferedService) => ({
      serviceId: service.id,
      code: service.code,
      name: service.name,
      serviceType: service.type,
      priceVnd: String(service.priceVnd ?? 0n),
      durationDays: service.durationDays,
      coverages: coveragesOf(service, offers, sentAt),
      serviceWarrantyUntil: service.redoneFreeUntil,
    }));
}

/** What can be proposed, whoever may do it, and how much can go back. */
function toPossiblePlans(
  claim: StoredClaim,
  offers: RepairOffers,
  money: RefundMoney,
  directReturnDays: number,
): Pick<
  ClaimStaffDetail,
  'proposals' | 'exchangeNeedsStoreFault' | 'refundOffer'
> {
  const { mostVnd } = money;
  const way = returnOf(claim, directReturnDays);
  const isRefundable = mostVnd > 0n && Boolean(way ?? claim.received);
  const exchange = exchangeOf(claim, offers);
  const proposals = CLAIM_RESOLUTIONS.filter(
    (resolution) =>
      !proposalRefusal(claim, resolution, false) &&
      (resolution !== 'REFUND' || isRefundable) &&
      (resolution !== 'EXCHANGE' || exchange),
  );
  return {
    proposals,
    exchangeNeedsStoreFault:
      proposals.includes('EXCHANGE') && exchange === 'ONLY_STORE_FAULT',
    refundOffer: isRefundable
      ? {
          maxAmountVnd: String(mostVnd),
          directReturnUntil: directReturnUntil(claim.ring, directReturnDays),
          needsNotRepairable: way === 'NOT_REPAIRABLE',
          needsStoreFault: !way,
          storeFaultAmountVnd: claim.received
            ? String(lostRingMoney(claim, money).amountVnd)
            : undefined,
        }
      : undefined,
  };
}

function toRefund({ resolution, payment }: StoredClaim) {
  return resolution === 'REFUND' && payment
    ? {
        paymentId: payment.id,
        amountVnd: String(payment.amountVnd),
        status: payment.status,
      }
    : undefined;
}

/** From the audit log, so the staff can send it again. */
function lastProposal(
  claim: StoredClaim,
  { stones }: Pick<RepairOffers, 'stones'>,
): ClaimProposal | undefined {
  if (claim.resolution) return undefined;
  const last = lastOf(claim, CLAIM_ACTION.PROPOSED, CLAIM_ACTION.AGREED);
  if (last?.action !== CLAIM_ACTION.PROPOSED) return undefined;
  const proposal = readProposalJson(last.changes);
  const { resolution, note, lines, days, isStoreFault } = proposal;
  return withParts(
    {
      resolution,
      note,
      lines: lines.map(toClaimLine),
      amountVnd: String(amountOfProposal(proposal)),
      durationDays: days,
      storeFault: isStoreFault,
    },
    proposal,
    stones,
  );
}
