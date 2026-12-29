import { Inject, Injectable } from '@nestjs/common';
import type {
  ClaimDetail,
  ClaimProposal,
  ClaimServiceOption,
  ClaimStaffDetail,
} from '@app/contracts';
import { workingDayAfter } from '../../../shared/claims/working-days';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import type { IssuedPart } from '../../../shared/stock-levels/issued-parts';
import { vietnamDate } from '../../../shared/vietnam-day';
import { amountOf, daysOf } from '../domain/claim-change';
import {
  canDo,
  isOverdue,
  isReadyToStart,
  staffActions,
  startBlockOf,
} from '../domain/claim-steps';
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

  /** For its requester. */
  forClaimant(claim: StoredClaim, now: Date): Promise<ClaimDetail> {
    const isOwner = claim.requester.userId === claim.ring.owner.userId;
    return this.detail(claim, isOwner, now);
  }

  async forStaff(claim: StoredClaim, now: Date): Promise<ClaimStaffDetail> {
    const [detail, offers, issuedParts] = await Promise.all([
      this.detail(claim, true, now),
      this.settings
        .serviceWarrantyDays()
        .then((serviceWarrantyDays) =>
          this.claims.offers(claim.ring, { now, serviceWarrantyDays }),
        ),
      claim.work && canDo('STOP_REPAIR', claim)
        ? this.claims.issuedParts(claim.work.id)
        : ([] as IssuedPart[]),
    ]);
    const { requester, ring, received } = claim;
    const escalation = lastOf(claim, CLAIM_ACTION.ESCALATED);
    const isOpenToProposals = canDo('PROPOSE', claim);
    return {
      claim: {
        ...detail,
        proposal:
          detail.proposal &&
          withParts(detail.proposal, claim.lines, offers.stones),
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
      underWarranty: isUnderWarranty(offers, claim.createdAt),
      ...(isOpenToProposals && {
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
    isOwner: boolean,
    now: Date,
  ): Promise<ClaimDetail> {
    const links = new AssetLinks();
    const ring = toClaimedRing(claim.ring, claim.serialNo, isOwner, links);
    const [pictures, expectedDate] = await Promise.all([
      this.pictures.links(claim.pictureIds),
      this.expectedDate(claim, now),
      this.files.attachPrivateUrls(links.all),
    ]);
    return toDetail(claim, { ring, pictures, expectedDate });
  }

  /** The day of the work order, or as if the work began today. Without the ring nobody knows. */
  private async expectedDate(
    { status, received, resolution, lines, work }: StoredClaim,
    now: Date,
  ): Promise<string | undefined> {
    if (status === 'IN_PROCESS') return work?.dueDate;
    const isWaiting =
      status === 'WAITING_CONFIRMATION' || status === 'UNDER_REVIEW';
    if (!isWaiting || !received || !resolution) return undefined;
    try {
      const holidays = await this.settings.holidays();
      return workingDayAfter(vietnamDate(now), daysOf(lines), holidays);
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

/** From the audit log, so the staff can send it again. */
function lastProposal(
  claim: StoredClaim,
  { stones }: Pick<RepairOffers, 'stones'>,
): ClaimProposal | undefined {
  if (claim.resolution) return undefined;
  const last = lastOf(claim, CLAIM_ACTION.PROPOSED, CLAIM_ACTION.AGREED);
  if (last?.action !== CLAIM_ACTION.PROPOSED) return undefined;
  const { resolution, note, lines } = readProposalJson(last.changes);
  return withParts(
    {
      resolution,
      note,
      lines: lines.map(toClaimLine),
      amountVnd: String(amountOf(lines)),
    },
    lines,
    stones,
  );
}
