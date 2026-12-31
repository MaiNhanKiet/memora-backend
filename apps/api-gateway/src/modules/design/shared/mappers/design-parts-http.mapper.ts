import type {
  DesignEngraving,
  EngravingPlacement,
  StonePlacement,
} from '@app/contracts';
import type {
  DesignEngravingDto,
  EngravingPlacementDto,
  StonePlacementDto,
} from '../dto/design-parts.response.dto';

export function toDesignEngravingDto(
  engraving: DesignEngraving,
): DesignEngravingDto {
  const { engravingType, zoneCode, placement } = engraving;
  return {
    engravingType,
    zoneCode,
    ...typeFields(engraving),
    placement: placement ? toEngravingPlacementDto(placement) : null,
  };
}

export function toStonePlacementDto({
  position = [],
  rotation = [],
}: StonePlacement): StonePlacementDto {
  return { position, rotation };
}

export function toEngravingPlacementDto(
  placement: EngravingPlacement,
): EngravingPlacementDto {
  return { ...toStonePlacementDto(placement), widthMm: placement.widthMm };
}

function typeFields(engraving: DesignEngraving): Partial<DesignEngravingDto> {
  switch (engraving.engravingType) {
    case 'TEXT':
      return {
        text: engraving.text ?? '',
        font: engraving.font ?? null,
        heightMm: engraving.heightMm ?? null,
      };
    case 'SOUNDWAVE':
      return {
        engravingSourceId: engraving.engravingSourceId ?? null,
        sourceName: engraving.sourceName ?? null,
        style: engraving.style,
        segmentStartMs: engraving.segmentStartMs ?? 0,
      };
    case 'FINGERPRINT':
      return {
        engravingSourceId: engraving.engravingSourceId ?? null,
        sourceName: engraving.sourceName ?? null,
        style: engraving.style,
      };
  }
}
