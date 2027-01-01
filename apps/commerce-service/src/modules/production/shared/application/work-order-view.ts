import type {
  WorkOrderDetail,
  WorkOrderEngraving,
  WorkOrderPart,
  WorkOrderSummary,
  MadeRing,
} from '@app/contracts';
import type { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import type { OrderedDesign } from '../../../shared/orders/design-snapshot';
import { vietnamDate } from '../../../shared/vietnam-day';
import type {
  ListedWorkOrder,
  RingEngraving,
  RingPart,
  StoredWorkOrder,
} from '../domain/stored-work-order';
import { isLate, promisedDate } from '../domain/work-dates';

export interface WorkOrderViewer {
  readonly links: AssetLinks;
  readonly now: Date;
  /** A Jeweler sees what to make: not the order, what the customer was told or the workshop. */
  readonly isStaff: boolean;
}

export function toWorkOrderSummary(
  work: ListedWorkOrder,
  { now, isStaff }: Pick<WorkOrderViewer, 'now' | 'isStaff'>,
): WorkOrderSummary {
  return {
    workOrderId: work.id,
    workOrderCode: work.code,
    workType: work.workType,
    status: work.status,
    orderCode: work.orderCode,
    ringItemId: work.ringItemId,
    itemNo: work.itemNo,
    ring: toMadeRing(work.design),
    jeweler: { ...work.jeweler },
    dueDate: work.dueDate,
    late: isLate(work, vietnamDate(now)),
    issueNote: work.issueNote,
    failedChecks: work.failedChecks,
    createdAt: work.createdAt.toISOString(),
    startedAt: work.startedAt?.toISOString(),
    completedAt: work.completedAt?.toISOString(),
    updatedAt: work.updatedAt.toISOString(),
    claimCode: work.claim?.code,
    isExchange: work.isExchange,
    reworkReason: work.reworkReason,
    ...(isStaff && {
      orderId: work.orderId,
      promisedDate: promisedDate(work),
      claimId: work.claim?.id,
      workshopBlankId: work.workshopBlankId,
    }),
  };
}

export function toWorkOrderDetail(
  work: StoredWorkOrder,
  viewer: WorkOrderViewer,
): WorkOrderDetail {
  const { links, isStaff } = viewer;
  const summary = toWorkOrderSummary(work, viewer);
  const { glbAssetId } = work.design;
  return {
    summary: {
      ...summary,
      ring: {
        ...summary.ring,
        model: glbAssetId ? links.to(glbAssetId) : undefined,
      },
    },
    instructions: work.instructions,
    reworkNote: work.reworkNote,
    ringStatus: work.ringStatus,
    serialNo: work.serialNo,
    approvedSpec: work.spec && {
      weightG: work.spec.weightG,
      bandWidthMm: work.spec.bandWidthMm,
      bandThicknessMm: work.spec.bandThicknessMm,
      faceWidthMm: work.spec.faceWidthMm,
    },
    parts: work.parts.map((part) => toPart(part, isStaff)),
    engravings: work.engravings.map((item) => toEngraving(item, links)),
    checks: work.checks.map((check) => ({
      checkId: check.id,
      result: check.result,
      checklist: { ...check.checklist },
      note: check.note,
      checkedBy: { ...check.checkedBy },
      checkedAt: check.checkedAt.toISOString(),
    })),
    pictures: work.pictures.map(({ assetId }) => ({ assetId })),
    assignedBy: isStaff && work.assignedBy ? { ...work.assignedBy } : undefined,
  };
}

export function toMadeRing(design: OrderedDesign): MadeRing {
  return {
    designType: design.designType,
    templateName: design.templateName,
    materialName: design.materialName,
    ringSizeCode: design.ringSizeCode,
    weightG: design.weightG,
  };
}

function toPart(part: RingPart, isStaff: boolean): WorkOrderPart {
  const { workshopBlank: blank } = part;
  return {
    componentId: part.componentId,
    componentType: part.componentType,
    sku: part.item?.sku,
    name: part.item?.name,
    positionCode: part.positionCode,
    quantity: part.quantity,
    allocations: part.allocations.map((item) => ({
      allocationId: item.allocationId,
      lotCode: item.lotCode,
      quantity: item.quantity,
      status: item.status,
      lotBlocked: item.status === 'RESERVED' && item.isLotBlocked,
    })),
    workshopBlank: blank && {
      status: blank.status,
      cadReference: blank.cadReference,
      supplierName: isStaff ? blank.supplierName : undefined,
    },
  };
}

function toEngraving(
  engraving: RingEngraving,
  links: AssetLinks,
): WorkOrderEngraving {
  const { artworkAssetId } = engraving;
  return {
    engravingId: engraving.id,
    engravingType: engraving.engravingType,
    zoneCode: engraving.zoneCode,
    status: engraving.status,
    text: engraving.text,
    font: engraving.font,
    heightMm: engraving.heightMm,
    style: engraving.style,
    artwork: artworkAssetId ? links.to(artworkAssetId) : undefined,
  };
}
