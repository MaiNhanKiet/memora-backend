import { toSafeInt64 } from '@app/common';
import type {
  ClaimableRing,
  ClaimDetail,
  ClaimedRing,
  ClaimFee,
  ClaimLine,
  ClaimListItem,
  ClaimPickupCode,
  ClaimProposal,
} from '@app/contracts';
import { toFileDto } from '../../../catalog/shared/mappers/catalog-http.mapper';
import type {
  ClaimableRingDto,
  ClaimDto,
  ClaimedRingDto,
  ClaimFeeDto,
  ClaimLineDto,
  ClaimPickupCodeDto,
  ClaimSummaryDto,
  OwnClaimListItemDto,
} from '../dto/claims.response.dto';

export function toClaimedRingDto(ring: ClaimedRing): ClaimedRingDto {
  return {
    serialNo: ring.serialNo,
    name: ring.name,
    materialName: ring.materialName ?? null,
    ringSizeCode: ring.ringSizeCode ?? null,
    model: ring.model ? toFileDto(ring.model) : null,
    orderId: ring.orderId ?? null,
    orderCode: ring.orderCode ?? null,
    warrantyExpiresAt: ring.warrantyExpiresAt ?? null,
  };
}

export function toClaimableRingDto(item: ClaimableRing): ClaimableRingDto {
  return {
    ringItemId: item.ringItemId,
    ring: toClaimedRingDto(item.ring),
    receivedAt: item.receivedAt ?? null,
    underWarranty: item.underWarranty ?? false,
    openClaimId: item.openClaimId ?? null,
    refusal: item.refusal ?? null,
  };
}

/** Without what the staff wrote down about the parts. */
export function toClaimLineDto(line: ClaimLine): ClaimLineDto {
  return {
    serviceId: line.serviceId,
    serviceName: line.serviceName,
    coverageType: line.coverageType,
    quantity: line.quantity,
    unitPriceVnd: toSafeInt64(line.unitPriceVnd),
    materialFeeVnd: toSafeInt64(line.materialFeeVnd),
    totalVnd: toSafeInt64(line.totalVnd),
    note: line.note ?? null,
  };
}

export function toProposalDto<Line>(
  proposal: ClaimProposal,
  toLine: (line: ClaimLine) => Line,
) {
  return {
    resolution: proposal.resolution,
    note: proposal.note,
    lines: (proposal.lines ?? []).map(toLine),
    amountVnd: toSafeInt64(proposal.amountVnd),
    durationDays: proposal.durationDays ?? 0,
    storeFault: proposal.storeFault ?? false,
    expectedDate: proposal.expectedDate ?? null,
    acceptedAt: proposal.acceptedAt ?? null,
  };
}

export function toClaimDto(claim: ClaimDetail): ClaimDto {
  return {
    claimId: claim.claimId,
    claimCode: claim.claimCode,
    status: claim.status,
    requestedType: claim.requestedType,
    description: claim.description,
    ring: toClaimedRingDto(claim.ring),
    ringInStore: claim.ringInStore ?? false,
    actions: claim.actions ?? [],
    storeMessage: claim.storeMessage ?? null,
    answers: claim.answers ?? [],
    proposal: claim.proposal
      ? toProposalDto(claim.proposal, toClaimLineDto)
      : null,
    ownerDecides: claim.ownerDecides ?? false,
    newSerialNo: claim.newSerialNo ?? null,
    fee: toFeeDto(claim.fee),
    pictures: (claim.pictures ?? []).map(toFileDto),
    timeline: (claim.timeline ?? []).map(({ code, at }) => ({ code, at })),
    createdAt: claim.createdAt,
    updatedAt: claim.updatedAt,
    closedAt: claim.closedAt ?? null,
  };
}

export function toFeeDto(fee: ClaimFee | undefined): ClaimFeeDto | null {
  return fee
    ? { amountVnd: toSafeInt64(fee.amountVnd), paidAt: fee.paidAt ?? null }
    : null;
}

export function toClaimPickupCodeDto({
  code,
  expiresAt,
}: ClaimPickupCode): ClaimPickupCodeDto {
  return { code, expiresAt };
}

export function toClaimSummaryDto(claim: ClaimListItem): ClaimSummaryDto {
  return {
    claimId: claim.claimId,
    claimCode: claim.claimCode,
    status: claim.status,
    requestedType: claim.requestedType,
    serialNo: claim.serialNo,
    ringName: claim.ringName,
    ringInStore: claim.ringInStore ?? false,
    createdAt: claim.createdAt,
    updatedAt: claim.updatedAt,
    closedAt: claim.closedAt ?? null,
  };
}

export function toOwnClaimListItemDto(
  claim: ClaimListItem,
): OwnClaimListItemDto {
  return {
    ...toClaimSummaryDto(claim),
    actions: claim.actions ?? [],
    ownerDecides: claim.ownerDecides ?? false,
  };
}
