import type {
  JewelerLoad,
  MadeRing,
  ProductionCounts,
  QcCheck,
  RingToMake,
  WorkOrderDetail,
  WorkOrderEngraving,
  WorkOrderPart,
  WorkOrderSummary,
} from '@app/contracts';
import {
  toFileDto,
  toIssueDto,
} from '../../../catalog/shared/mappers/catalog-http.mapper';
import type {
  AdminWorkOrderDto,
  AdminWorkOrderSummaryDto,
  JewelerLoadDto,
  MadeRingDto,
  ProductionCountsDto,
  QcCheckDto,
  RingToMakeDto,
  WorkOrderDto,
  WorkOrderEngravingDto,
  WorkOrderPartDto,
  WorkOrderSummaryDto,
} from '../dto/work-orders.response.dto';

// Fields are listed one by one: what only the staff may know does not reach a Jeweler by itself.

export function toRingToMakeDto(ring: RingToMake): RingToMakeDto {
  return {
    ringItemId: ring.ringItemId,
    itemNo: ring.itemNo,
    orderId: ring.orderId,
    orderCode: ring.orderCode,
    depositPaidAt: ring.depositPaidAt,
    ring: toMadeRingDto(ring.ring),
    promisedDate: ring.promisedDate ?? null,
    ready: ring.ready ?? false,
    blocks: (ring.blocks ?? []).map(toIssueDto),
    isRework: ring.isRework ?? false,
    suggestedJewelerUserId: ring.suggestedJewelerUserId ?? null,
    suggestedDueDate: ring.suggestedDueDate ?? null,
    reworkNote: ring.reworkNote ?? null,
  };
}

export function toJewelerLoadDto(jeweler: JewelerLoad): JewelerLoadDto {
  return {
    userId: jeweler.userId,
    fullName: jeweler.fullName,
    assigned: jeweler.assigned ?? 0,
    inProgress: jeweler.inProgress ?? 0,
    pendingQc: jeweler.pendingQc ?? 0,
  };
}

export function toWorkOrderSummaryDto(
  work: WorkOrderSummary,
): WorkOrderSummaryDto {
  const { userId, fullName } = work.jeweler;
  return {
    workOrderId: work.workOrderId,
    workOrderCode: work.workOrderCode,
    workType: work.workType,
    status: work.status,
    orderCode: work.orderCode,
    claimCode: work.claimCode ?? null,
    isExchange: work.isExchange ?? false,
    reworkReason: work.reworkReason ?? null,
    ringItemId: work.ringItemId,
    itemNo: work.itemNo,
    ring: toMadeRingDto(work.ring),
    jeweler: { userId, fullName },
    dueDate: work.dueDate ?? null,
    late: work.late ?? false,
    issueNote: work.issueNote ?? null,
    failedChecks: work.failedChecks ?? 0,
    createdAt: work.createdAt,
    startedAt: work.startedAt ?? null,
    completedAt: work.completedAt ?? null,
    updatedAt: work.updatedAt,
  };
}

export function toAdminWorkOrderSummaryDto(
  work: WorkOrderSummary,
): AdminWorkOrderSummaryDto {
  return {
    ...toWorkOrderSummaryDto(work),
    orderId: work.orderId ?? '',
    claimId: work.claimId ?? null,
    workshopBlankId: work.workshopBlankId ?? null,
    promisedDate: work.promisedDate ?? null,
  };
}

export function toWorkOrderDto(work: WorkOrderDetail): WorkOrderDto {
  const { approvedSpec } = work;
  return {
    ...toWorkOrderSummaryDto(work.summary),
    instructions: work.instructions ?? null,
    reworkNote: work.reworkNote ?? null,
    ringStatus: work.ringStatus,
    serialNo: work.serialNo ?? null,
    approvedSpec: approvedSpec
      ? {
          weightG: approvedSpec.weightG,
          bandWidthMm: approvedSpec.bandWidthMm,
          bandThicknessMm: approvedSpec.bandThicknessMm,
          faceWidthMm: approvedSpec.faceWidthMm ?? null,
        }
      : null,
    pictures: (work.pictures ?? []).map(toFileDto),
    parts: (work.parts ?? []).map(toPartDto),
    engravings: (work.engravings ?? []).map(toEngravingDto),
    checks: (work.checks ?? []).map(toCheckDto),
  };
}

export function toAdminWorkOrderDto(work: WorkOrderDetail): AdminWorkOrderDto {
  const { assignedBy } = work;
  return {
    ...toWorkOrderDto(work),
    ...toAdminWorkOrderSummaryDto(work.summary),
    parts: (work.parts ?? []).map((part) => {
      const dto = toPartDto(part);
      return {
        ...dto,
        workshopBlank: dto.workshopBlank && {
          ...dto.workshopBlank,
          supplierName: part.workshopBlank?.supplierName ?? null,
        },
      };
    }),
    assignedBy: assignedBy
      ? { userId: assignedBy.userId, fullName: assignedBy.fullName }
      : null,
  };
}

export function toProductionCountsDto(
  counts: ProductionCounts,
): ProductionCountsDto {
  return {
    readyToAssign: counts.readyToAssign ?? 0,
    blocked: counts.blocked ?? 0,
    assigned: counts.assigned ?? 0,
    inProgress: counts.inProgress ?? 0,
    pendingQc: counts.pendingQc ?? 0,
    late: counts.late ?? 0,
    withIssue: counts.withIssue ?? 0,
  };
}

function toMadeRingDto(ring: MadeRing): MadeRingDto {
  return {
    designType: ring.designType,
    templateName: ring.templateName,
    materialName: ring.materialName,
    ringSizeCode: ring.ringSizeCode,
    weightG: ring.weightG ?? null,
    model: ring.model ? toFileDto(ring.model) : null,
  };
}

function toPartDto(part: WorkOrderPart): WorkOrderPartDto {
  const { workshopBlank: blank } = part;
  return {
    componentId: part.componentId,
    componentType: part.componentType,
    sku: part.sku ?? null,
    name: part.name ?? null,
    positionCode: part.positionCode ?? null,
    quantity: part.quantity,
    allocations: (part.allocations ?? []).map((allocation) => ({
      allocationId: allocation.allocationId,
      lotCode: allocation.lotCode,
      quantity: allocation.quantity,
      status: allocation.status,
      lotBlocked: allocation.lotBlocked ?? false,
    })),
    workshopBlank: blank
      ? { status: blank.status, cadReference: blank.cadReference ?? null }
      : null,
  };
}

function toEngravingDto(engraving: WorkOrderEngraving): WorkOrderEngravingDto {
  return {
    engravingId: engraving.engravingId,
    engravingType: engraving.engravingType,
    zoneCode: engraving.zoneCode,
    status: engraving.status,
    text: engraving.text ?? null,
    font: engraving.font ?? null,
    heightMm: engraving.heightMm ?? null,
    style: engraving.style ?? null,
    artwork: engraving.artwork ? toFileDto(engraving.artwork) : null,
  };
}

function toCheckDto(check: QcCheck): QcCheckDto {
  const { checklist, checkedBy } = check;
  return {
    checkId: check.checkId,
    result: check.result,
    checklist: {
      size: checklist.size ?? false,
      material: checklist.material ?? false,
      surface: checklist.surface ?? false,
      stones: checklist.stones,
      engraving: checklist.engraving,
    },
    note: check.note ?? null,
    checkedBy: { userId: checkedBy.userId, fullName: checkedBy.fullName },
    checkedAt: check.checkedAt,
  };
}
