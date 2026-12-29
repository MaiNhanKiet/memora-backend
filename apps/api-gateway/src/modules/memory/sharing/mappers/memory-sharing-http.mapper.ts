import type {
  RingScanResponse,
  ScannedEngraving,
  ScannedRing,
} from '@app/contracts';
import { toFileDto } from '../../../catalog/shared/mappers/catalog-http.mapper';
import { toStonePlacementDto } from '../../../design/shared/mappers/design-parts-http.mapper';
import type {
  RingScanDto,
  ScannedEngravingDto,
  ScannedRingDto,
} from '../dto/memory-sharing.dto';

export function toRingScanDto(scan: RingScanResponse): RingScanDto {
  return {
    matched: scan.matched ?? false,
    scanToken: scan.scanToken ?? null,
    expiresAt: scan.expiresAt ?? null,
    confidence: scan.confidence ?? null,
    quad: scan.quad ?? [],
    frameWidth: scan.frameWidth ?? 0,
    frameHeight: scan.frameHeight ?? 0,
    ring: scan.ring ? toScannedRingDto(scan.ring) : null,
  };
}

function toScannedRingDto(ring: ScannedRing): ScannedRingDto {
  return {
    designType: ring.designType,
    templateId: ring.templateId ?? null,
    templateName: ring.templateName,
    materialId: ring.materialId ?? null,
    materialName: ring.materialName,
    materialColorHex: ring.materialColorHex ?? null,
    ringSizeCode: ring.ringSizeCode,
    model: ring.model ? toFileDto(ring.model) : null,
    glbScale: ring.glbScale ?? null,
    stones: (ring.stones ?? []).map((stone) => ({
      positionCode: stone.positionCode,
      gemstoneId: stone.gemstoneId,
      name: stone.name,
      quantity: stone.quantity,
      placements: (stone.placements ?? []).map(toStonePlacementDto),
    })),
    engraving: ring.engraving ? toEngravingDto(ring.engraving) : null,
  };
}

function toEngravingDto(engraving: ScannedEngraving): ScannedEngravingDto {
  return {
    zoneCode: engraving.zoneCode,
    style: engraving.style ?? null,
    artwork: toFileDto(engraving.artwork),
    placement: engraving.placement
      ? toStonePlacementDto(engraving.placement)
      : null,
    widthMm: engraving.widthMm ?? null,
  };
}
