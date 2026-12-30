import { toSafeInt64 } from '@app/common';
import type {
  ClaimEvent,
  ClaimLine,
  ClaimListItem,
  ClaimPerson,
  ClaimProposal,
  ClaimRingLookup,
  ClaimServiceOption,
  ClaimStaffDetail,
  ClaimStageCounts,
  ClaimWorkOrder,
  ProposedService,
} from '@app/contracts';
import {
  toClaimDto,
  toClaimedRingDto,
  toClaimLineDto,
  toClaimSummaryDto,
  toFeeDto,
  toProposalDto,
} from '../../claims/mappers/claims-http.mapper';
import type { ProposedServiceBodyDto } from '../dto/claims-staff.request.dto';
import type {
  ClaimEventDto,
  ClaimPersonDto,
  ClaimServiceOptionDto,
  ClaimStageCountsDto,
  ClaimWorkOrderDto,
  RingLookupDto,
  StaffClaimDto,
  StaffClaimLineDto,
  StaffClaimListItemDto,
  StaffClaimProposalDto,
} from '../dto/claims-staff.response.dto';

export function toStaffClaimListItemDto(
  claim: ClaimListItem,
): StaffClaimListItemDto {
  const { staff } = claim;
  return {
    ...toClaimSummaryDto(claim),
    requesterName: staff?.requesterName ?? '',
    requesterPhone: staff?.requesterPhone ?? null,
    requesterEmail: staff?.requesterEmail ?? null,
    dueAt: staff?.dueAt ?? null,
    overdue: staff?.overdue ?? false,
    needsManager: staff?.needsManager ?? false,
    fee: toFeeDto(staff?.fee),
    resolution: staff?.resolution ?? null,
  };
}

export function toStaffClaimDto(detail: ClaimStaffDetail): StaffClaimDto {
  const { claim, escalation, lastProposal, metal, refund, refundOffer } =
    detail;
  return {
    ...toClaimDto(claim),
    proposal: claim.proposal ? toStaffProposalDto(claim.proposal) : null,
    lastProposal: lastProposal ? toStaffProposalDto(lastProposal) : null,
    ringItemId: detail.ringItemId,
    currentSerialNo: detail.currentSerialNo ?? null,
    requester: toPersonDto(detail.requester),
    owner: toPersonDto(detail.owner),
    relation: detail.relation ?? null,
    receivedAt: detail.receivedAt ?? null,
    receivedCondition: detail.receivedCondition ?? null,
    receivedBy: detail.receivedBy ?? null,
    dueAt: detail.dueAt ?? null,
    overdue: detail.overdue ?? false,
    escalation: escalation
      ? {
          reason: escalation.reason,
          at: escalation.at,
          by: escalation.by ?? null,
        }
      : null,
    readyToStart: detail.readyToStart ?? false,
    startBlockedBy: detail.startBlockedBy ?? null,
    workOrder: detail.workOrder ? toWorkOrderDto(detail.workOrder) : null,
    staffActions: detail.staffActions ?? [],
    needsPickupCode: detail.needsPickupCode ?? false,
    proposals: detail.proposals ?? [],
    exchangeNeedsStoreFault: detail.exchangeNeedsStoreFault ?? false,
    refundOffer: refundOffer
      ? {
          maxAmountVnd: toSafeInt64(refundOffer.maxAmountVnd),
          directReturnUntil: refundOffer.directReturnUntil ?? null,
          needsNotRepairable: refundOffer.needsNotRepairable ?? false,
          needsStoreFault: refundOffer.needsStoreFault ?? false,
          storeFaultAmountVnd: toVnd(refundOffer.storeFaultAmountVnd),
        }
      : null,
    refund: refund
      ? {
          paymentId: refund.paymentId,
          amountVnd: toSafeInt64(refund.amountVnd),
          status: refund.status,
        }
      : null,
    underWarranty: detail.underWarranty ?? false,
    services: (detail.services ?? []).map(toServiceOptionDto),
    metal: metal
      ? {
          materialName: metal.materialName,
          pricePerGramVnd: toVnd(metal.pricePerGramVnd),
        }
      : null,
    stones: (detail.stones ?? []).map((stone) => ({
      componentId: stone.componentId,
      name: stone.name,
      positionCode: stone.positionCode,
      quantity: stone.quantity,
      missing: stone.missing ?? 0,
      priceVnd: toVnd(stone.priceVnd),
    })),
  };
}

export function toRingLookupDto(found: ClaimRingLookup): RingLookupDto {
  return {
    ringItemId: found.ringItemId,
    ring: toClaimedRingDto(found.ring),
    ownerName: found.ownerName,
    receivedAt: found.receivedAt ?? null,
    underWarranty: found.underWarranty ?? false,
    services: (found.services ?? []).map(toServiceOptionDto),
    refusal: found.refusal ?? null,
    currentSerialNo: found.currentSerialNo ?? null,
    claims: (found.claims ?? []).map(toStaffClaimListItemDto),
  };
}

export function toStageCountsDto(
  counts: ClaimStageCounts,
): ClaimStageCountsDto {
  return {
    submitted: counts.submitted ?? 0,
    needsInfo: counts.needsInfo ?? 0,
    waitingProduct: counts.waitingProduct ?? 0,
    underReview: counts.underReview ?? 0,
    waitingConfirmation: counts.waitingConfirmation ?? 0,
    inProcess: counts.inProcess ?? 0,
    refundPending: counts.refundPending ?? 0,
    readyForHandover: counts.readyForHandover ?? 0,
    closed: counts.closed ?? 0,
    rejected: counts.rejected ?? 0,
    cancelled: counts.cancelled ?? 0,
    overdue: counts.overdue ?? 0,
    needsManager: counts.needsManager ?? 0,
  };
}

export function toClaimEventDto({
  eventId,
  action,
  at,
  actor,
  changesJson,
}: ClaimEvent): ClaimEventDto {
  return {
    eventId,
    action,
    at,
    actor: actor ? { userId: actor.userId, fullName: actor.fullName } : null,
    changes: changesJson
      ? (JSON.parse(changesJson) as Record<string, unknown>)
      : null,
  };
}

export function toProposedService(
  service: ProposedServiceBodyDto,
): ProposedService {
  return {
    serviceId: service.serviceId,
    coverageType: service.coverageType,
    quantity: service.quantity ?? undefined,
    note: service.note ?? undefined,
    // toFixed: a very small number has no exponent then.
    metalGrams: service.metalGrams?.toFixed(3),
    stones: service.stones?.map(({ componentId, quantity }) => ({
      componentId,
      quantity,
    })),
  };
}

function toStaffProposalDto(proposal: ClaimProposal): StaffClaimProposalDto {
  return {
    ...toProposalDto(proposal, toStaffLineDto),
    sourcePaymentId: proposal.sourcePaymentId ?? null,
    notRepairable: proposal.notRepairable ?? false,
  };
}

function toStaffLineDto(line: ClaimLine): StaffClaimLineDto {
  return {
    ...toClaimLineDto(line),
    metalGrams: line.metalGrams ?? null,
    stones: (line.stones ?? []).map((stone) => ({
      componentId: stone.componentId,
      name: stone.name,
      positionCode: stone.positionCode,
      quantity: stone.quantity,
    })),
  };
}

function toServiceOptionDto(option: ClaimServiceOption): ClaimServiceOptionDto {
  return {
    serviceId: option.serviceId,
    code: option.code,
    name: option.name,
    serviceType: option.serviceType,
    priceVnd: toSafeInt64(option.priceVnd),
    durationDays: option.durationDays ?? 0,
    coverages: option.coverages ?? [],
    serviceWarrantyUntil: option.serviceWarrantyUntil ?? null,
  };
}

function toWorkOrderDto(work: ClaimWorkOrder): ClaimWorkOrderDto {
  return {
    workOrderId: work.workOrderId,
    workOrderCode: work.workOrderCode,
    status: work.status,
    jewelerName: work.jewelerName,
    dueDate: work.dueDate ?? null,
    issuedParts: (work.issuedParts ?? []).map((part) => ({
      allocationId: part.allocationId,
      name: part.name,
      positionCode: part.positionCode ?? null,
      quantity: part.quantity,
      lotCode: part.lotCode,
    })),
  };
}

function toPersonDto(person: ClaimPerson): ClaimPersonDto {
  return {
    userId: person.userId,
    fullName: person.fullName,
    phone: person.phone ?? null,
    email: person.email ?? null,
    hasAccount: person.hasAccount ?? false,
  };
}

function toVnd(amount: string | undefined): number | null {
  return amount ? toSafeInt64(amount) : null;
}
