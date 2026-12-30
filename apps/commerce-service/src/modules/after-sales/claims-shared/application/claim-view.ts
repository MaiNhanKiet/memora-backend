import type {
  CatalogAssetLink,
  ClaimDetail,
  ClaimFee,
  ClaimedRing,
  ClaimLine,
  ClaimListItem,
  ClaimPerson,
  ClaimProposal,
  ClaimTimelineCode,
  ClaimTimelineEntry,
} from '@app/contracts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import {
  amountOf,
  daysOf,
  lineTotal,
  type PlanDetails,
} from '../domain/claim-change';
import { actionsOf, handoverOf, type Handover } from '../domain/claim-steps';
import { atCurrentPrice } from '../domain/price-proposal';
import type { OfferedStone } from '../domain/repair-offers';
import {
  CLAIM_ACTION,
  lastOf,
  type Person,
  type StoredClaim,
  type StoredLine,
  type StoredRing,
} from '../domain/stored-claim';
import type { ListedClaim } from './claim-store.port';

/** Plain objects of the contracts. Nothing here asks anybody. */

const TIMELINE: Readonly<Record<string, ClaimTimelineCode>> = {
  [CLAIM_ACTION.SUBMITTED]: 'SUBMITTED',
  [CLAIM_ACTION.INFO_ASKED]: 'INFO_ASKED',
  [CLAIM_ACTION.INFO_SENT]: 'INFO_SENT',
  [CLAIM_ACTION.RING_ASKED]: 'RING_ASKED',
  [CLAIM_ACTION.RING_RECEIVED]: 'RING_RECEIVED',
  [CLAIM_ACTION.PROPOSED]: 'PROPOSED',
  [CLAIM_ACTION.AGREED]: 'AGREED',
  [CLAIM_ACTION.DECLINED]: 'DECLINED',
  [CLAIM_ACTION.WORK_STARTED]: 'WORK_STARTED',
  [CLAIM_ACTION.WORK_STOPPED]: 'WORK_STOPPED',
  [CLAIM_ACTION.WORK_PASSED]: 'READY',
  [CLAIM_ACTION.FEE_PAID]: 'FEE_PAID',
  [CLAIM_ACTION.REJECTED]: 'REJECTED',
  [CLAIM_ACTION.CANCELLED]: 'CANCELLED',
  [CLAIM_ACTION.CLOSED]: 'CLOSED',
};

/** Who looks at a claim. The staff see everything. */
export interface ClaimViewer {
  readonly isRequester: boolean;
  readonly isOwner: boolean;
}

/**
 * Money back is between the store and the buyer (AFT-15). Somebody else who brought the ring reads that the
 * owner decides, not how much; the buyer reads nothing that the other person wrote, sent or pays.
 */
export function toDetail(
  claim: StoredClaim,
  {
    ring,
    pictures,
    expectedDate,
    viewer,
  }: {
    readonly ring: ClaimedRing;
    readonly pictures: CatalogAssetLink[];
    readonly expectedDate?: string;
    readonly viewer: ClaimViewer;
  },
): ClaimDetail {
  const isRingInStore = claim.received !== undefined;
  const { isRequester, isOwner } = viewer;
  return {
    claimId: claim.id,
    claimCode: claim.code,
    status: claim.status,
    requestedType: claim.requestedType,
    description: isRequester ? claim.description : '',
    ring,
    ringInStore: isRingInStore,
    actions: actionsOf(viewer, { ...handoverOf(claim), isRingInStore }),
    storeMessage: isRequester ? storeMessage(claim) : undefined,
    answers: isRequester
      ? claim.history
          .filter(({ action }) => action === CLAIM_ACTION.INFO_SENT)
          .flatMap(({ changes }) => textOf(changes.text) ?? [])
      : [],
    proposal: (claim.resolution === 'REFUND' ? isOwner : isRequester)
      ? toProposal(claim, expectedDate)
      : undefined,
    ownerDecides: ownerDecides(claim, viewer),
    pictures: isRequester ? pictures : [],
    timeline: toTimeline(claim),
    createdAt: claim.createdAt.toISOString(),
    updatedAt: claim.updatedAt.toISOString(),
    closedAt: claim.closedAt?.toISOString(),
    fee: isRequester ? toFee(claim, claim.payment?.paidAt) : undefined,
    newSerialNo: claim.newSerialNo,
  };
}

/** For somebody else than the buyer: the proposal is not theirs to answer. */
export function ownerDecides(
  { resolution }: Pick<Handover, 'resolution'>,
  { isOwner }: ClaimViewer,
): boolean {
  return resolution === 'REFUND' && !isOwner;
}

/** Somebody who is not the buyer sees the ring, and nothing of the order or its owner (AFT-16). */
export function toClaimedRing(
  ring: StoredRing,
  serialNo: string,
  isOwner: boolean,
  links: AssetLinks,
): ClaimedRing {
  const { design } = ring;
  return {
    serialNo,
    name: design.templateName,
    ...(isOwner && {
      materialName: design.materialName,
      ringSizeCode: design.ringSizeCode,
      model: design.glbAssetId ? links.to(design.glbAssetId) : undefined,
      orderId: ring.orderId,
      orderCode: ring.orderCode,
      warrantyExpiresAt: ring.warrantyExpiresAt?.toISOString(),
    }),
  };
}

export function toListItem(claim: ListedClaim): ClaimListItem {
  return {
    claimId: claim.id,
    claimCode: claim.code,
    status: claim.status,
    requestedType: claim.requestedType,
    serialNo: claim.serialNo,
    ringName: claim.ringName,
    ringInStore: claim.isRingInStore,
    createdAt: claim.createdAt.toISOString(),
    updatedAt: claim.updatedAt.toISOString(),
    closedAt: claim.closedAt?.toISOString(),
  };
}

export function toPerson({
  userId,
  fullName,
  phone,
  email,
  hasAccount,
}: Person): ClaimPerson {
  return { userId, fullName, phone, email, hasAccount };
}

/** With what only the staff see: the stones and the metal of each line, and where money goes back to. */
export function withParts(
  proposal: ClaimProposal,
  {
    lines,
    refund,
  }: Pick<PlanDetails, 'refund'> & {
    readonly lines: readonly Pick<StoredLine, 'metalGrams' | 'stones'>[];
  },
  stones: readonly OfferedStone[],
): ClaimProposal {
  return {
    ...proposal,
    sourcePaymentId: refund?.sourcePaymentId,
    notRepairable: refund?.isNotRepairable,
    lines: proposal.lines?.map((line, index) => ({
      ...line,
      metalGrams: lines[index].metalGrams
        ? Number(lines[index].metalGrams)
        : undefined,
      stones: lines[index].stones.map(({ componentId, quantity }) => {
        const place = stones.find((stone) => stone.componentId === componentId);
        return {
          componentId,
          quantity,
          name: place?.name ?? '',
          positionCode: place?.positionCode ?? '',
        };
      }),
    })),
  };
}

export function toClaimLine(
  line: Pick<
    StoredLine,
    | 'serviceId'
    | 'serviceName'
    | 'coverage'
    | 'quantity'
    | 'unitPriceVnd'
    | 'materialFeeVnd'
    | 'note'
  >,
): ClaimLine {
  return {
    serviceId: line.serviceId,
    serviceName: line.serviceName,
    coverageType: line.coverage,
    quantity: line.quantity,
    unitPriceVnd: String(line.unitPriceVnd),
    materialFeeVnd: String(line.materialFeeVnd),
    totalVnd: String(lineTotal(line)),
    note: line.note,
  };
}

/** The lines as the customer would agree to them now (AFT-12). */
export function linesToAgree({
  lines,
  acceptedAt,
}: Pick<StoredClaim, 'lines' | 'acceptedAt'>): readonly StoredLine[] {
  return acceptedAt ? lines : lines.map(atCurrentPrice);
}

function toProposal(
  claim: StoredClaim,
  expectedDate: string | undefined,
): ClaimProposal | undefined {
  if (!claim.resolution) return undefined;
  const lines = linesToAgree(claim);
  return {
    resolution: claim.resolution,
    note: claim.note ?? '',
    lines: lines.map(toClaimLine),
    // A refund has an amount and no lines.
    amountVnd: String(lines.length > 0 ? amountOf(lines) : claim.amountVnd),
    durationDays: daysOf({ days: claim.days, lines }),
    storeFault: claim.isStoreFault,
    expectedDate,
    acceptedAt: claim.acceptedAt?.toISOString(),
  };
}

/** Money back is an amount too, but nobody pays it here. */
export function toFee(
  {
    status,
    resolution,
    amountVnd,
  }: Pick<Handover, 'status' | 'resolution' | 'amountVnd'>,
  paidAt: Date | undefined,
): ClaimFee | undefined {
  const isAsked = status === 'READY_FOR_HANDOVER' || status === 'CLOSED';
  if (!isAsked || resolution !== 'REPAIR' || amountVnd === 0n) return undefined;
  return {
    amountVnd: String(amountVnd),
    paidAt: paidAt?.toISOString(),
  };
}

function storeMessage(claim: StoredClaim): string | undefined {
  switch (claim.status) {
    case 'NEEDS_INFO':
      return textOf(lastOf(claim, CLAIM_ACTION.INFO_ASKED)?.changes.note);
    case 'WAITING_PRODUCT': {
      // After a yes the proposal says why the ring is needed.
      const last = lastOf(claim, CLAIM_ACTION.RING_ASKED, CLAIM_ACTION.AGREED);
      return last?.action === CLAIM_ACTION.RING_ASKED
        ? textOf(last.changes.note)
        : undefined;
    }
    case 'REJECTED':
      return claim.note;
    default:
      return undefined;
  }
}

/** The columns fill in what a claim without an audit log cannot tell. */
function toTimeline(claim: StoredClaim): ClaimTimelineEntry[] {
  const entries = claim.history.flatMap(({ action, at }) => {
    const code = TIMELINE[action];
    return code ? [{ code, at }] : [];
  });
  const columns: readonly (readonly [ClaimTimelineCode, Date | undefined])[] = [
    ['SUBMITTED', claim.createdAt],
    ['RING_RECEIVED', claim.received?.at],
    ['AGREED', claim.acceptedAt],
    [
      claim.status === 'REJECTED' || claim.status === 'CANCELLED'
        ? claim.status
        : 'CLOSED',
      claim.closedAt,
    ],
  ];
  for (const [code, at] of columns) {
    if (at && !entries.some((entry) => entry.code === code)) {
      entries.push({ code, at });
    }
  }
  return entries
    .toSorted((a, b) => a.at.getTime() - b.at.getTime())
    .map(({ code, at }) => ({ code, at: at.toISOString() }));
}

export function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}
