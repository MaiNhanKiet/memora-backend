import { toSafeInt64 } from '@app/common';
import type {
  CustomRingEstimate,
  Design,
  DesignChanges,
  DesignEngraving,
  DesignFields,
  DesignRing,
  DesignStone,
  QuotedDesign,
} from '@app/contracts';
import {
  toFileDto,
  toIssueDto,
} from '../../../catalog/shared/mappers/catalog-http.mapper';
import { toPriceEstimateLineDto } from '../../../pricing/estimates/mappers/price-estimate-http.mapper';
import {
  toDesignEngravingDto,
  toStonePlacementDto,
} from '../../shared/mappers/design-parts-http.mapper';
import type {
  DesignChangesBodyDto,
  DesignEngravingBodyDto,
  DesignStoneBodyDto,
  UpdateDesignBodyDto,
} from '../dto/designs.request.dto';
import type { QuotedDesignDto } from '../../quotes/dto/quotes.response.dto';
import type {
  CustomRingEstimateDto,
  DesignDto,
  DesignRingDto,
  DesignStoneDto,
} from '../dto/designs.response.dto';

export function toDesignFields(
  body: Omit<UpdateDesignBodyDto, 'expectedUpdatedAt'>,
): DesignFields {
  return {
    designType: body.designType ?? undefined,
    name: removed(body.name, ''),
    ringVariantId: removed(body.ringVariantId, ''),
    materialId: removed(body.materialId, ''),
    ringSizeId: removed(body.ringSizeId, ''),
    changes: body.changes ? toChanges(body.changes) : undefined,
    glbScale: removed(body.glbScale, 0),
    stones: body.stones ? { items: body.stones.map(toStone) } : undefined,
    engravings: body.engravings
      ? { items: body.engravings.map(toEngraving) }
      : undefined,
    memoryEnabled: body.memoryEnabled ?? undefined,
    quantity: body.quantity ?? undefined,
  };
}

export function toStone(stone: DesignStoneBodyDto): DesignStone {
  return {
    positionCode: stone.positionCode,
    gemstoneId: stone.gemstoneId,
    quantity: stone.quantity,
    placements: stone.placements ?? undefined,
  };
}

export function toEngraving(
  engraving: DesignEngravingBodyDto,
): DesignEngraving {
  return {
    engravingType: engraving.engravingType,
    zoneCode: engraving.zoneCode,
    text: engraving.text ?? undefined,
    font: engraving.font ?? undefined,
    heightMm: engraving.heightMm ?? undefined,
    engravingSourceId: engraving.engravingSourceId ?? undefined,
    style: engraving.style ?? undefined,
    segmentStartMs: engraving.segmentStartMs ?? undefined,
    placement: engraving.placement ?? undefined,
  };
}

export function toDesignDto(design: Design): DesignDto {
  return {
    ...toQuotedDesignDto(design),
    designId: design.designId,
    designType: design.designType,
    status: design.status,
    quantity: design.quantity,
    issues: (design.issues ?? []).map(toIssueDto),
    createdAt: design.createdAt,
    updatedAt: design.updatedAt,
  };
}

/** The ring of a design, or of one version of it. */
export function toQuotedDesignDto(design: QuotedDesign): QuotedDesignDto {
  return {
    name: design.name ?? null,
    ringVariantId: design.ringVariantId ?? null,
    materialId: design.materialId ?? null,
    materialName: design.materialName ?? null,
    ringSizeId: design.ringSizeId ?? null,
    ringSizeCode: design.ringSizeCode ?? null,
    changes: toChanges(design.changes ?? {}),
    glbScale: design.glbScale ?? null,
    stones: (design.stones ?? []).map(toStoneDto),
    engravings: (design.engravings ?? []).map(toDesignEngravingDto),
    memoryEnabled: design.memoryEnabled ?? false,
    glb: design.glb ? toFileDto(design.glb) : null,
    ring: design.ring ? toRingDto(design.ring) : null,
  };
}

export function toCustomRingEstimateDto(
  estimate: CustomRingEstimate,
): CustomRingEstimateDto {
  return {
    weightSource: estimate.weightSource,
    weightG: estimate.weightG,
    lines: (estimate.lines ?? []).map(toPriceEstimateLineDto),
    totalVnd: estimate.totalVnd ? toSafeInt64(estimate.totalVnd) : null,
    missing: (estimate.missing ?? []).map(toIssueDto),
    pricedAt: estimate.pricedAt,
  };
}

/** Null is not sent over gRPC: another value says "remove it". */
function removed<T>(value: T | null | undefined, sign: T): T | undefined {
  return value === null ? sign : value;
}

function toChanges(changes: DesignChanges | DesignChangesBodyDto) {
  return {
    bandWidthMm: changes.bandWidthMm ?? undefined,
    bandThicknessMm: changes.bandThicknessMm ?? undefined,
    faceWidthMm: changes.faceWidthMm ?? undefined,
  };
}

function toStoneDto(stone: DesignStone): DesignStoneDto {
  return {
    positionCode: stone.positionCode,
    gemstoneId: stone.gemstoneId,
    quantity: stone.quantity,
    placements: (stone.placements ?? []).map(toStonePlacementDto),
    sku: stone.sku ?? null,
    name: stone.name ?? null,
  };
}

export function toRingDto(ring: DesignRing): DesignRingDto {
  return {
    sku: ring.sku,
    templateId: ring.templateId,
    templateName: ring.templateName,
    materialName: ring.materialName,
    ringSizeCode: ring.ringSizeCode,
    innerDiameterMm: ring.innerDiameterMm,
    coverImage: ring.coverImage ? toFileDto(ring.coverImage) : null,
  };
}
