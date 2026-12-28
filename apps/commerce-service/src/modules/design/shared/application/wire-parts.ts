import type {
  DesignEngraving as WireEngraving,
  DesignStone as WireStone,
  EngravingPlacement as WireEngravingPlacement,
  StonePlacement as WirePlacement,
} from '@app/contracts';
import type { OwnEngravingSource } from '../../../shared/engraving-sources/own-engraving-sources';
import type { ConfiguredGemstone } from '../../../shared/ring-configuration';
import type {
  DesignStone,
  Engraving,
  EngravingPlacement,
  Placement,
} from '../domain/design-config';

/** A stone of an answer, with the name of its gemstone. */
export function toWireStone(
  stone: Omit<DesignStone, 'placements'> & Partial<DesignStone>,
  gemstones: ReadonlyMap<string, ConfiguredGemstone>,
): WireStone {
  const gemstone = gemstones.get(stone.gemstoneId);
  return {
    positionCode: stone.positionCode,
    gemstoneId: stone.gemstoneId,
    quantity: stone.quantity,
    placements: stone.placements?.map(toWirePlacement),
    sku: gemstone?.sku,
    name: gemstone?.name,
  };
}

/** An engraving of an answer, with the name of its recording while it exists. */
export function toWireEngraving(
  engraving: Engraving,
  sources: ReadonlyMap<string, OwnEngravingSource>,
): WireEngraving {
  const { engravingType, zoneCode, placement } = engraving;
  const base = {
    engravingType,
    zoneCode,
    placement: placement && toWireEngravingPlacement(placement),
  };
  switch (engraving.engravingType) {
    case 'TEXT':
      return {
        ...base,
        text: engraving.text,
        font: engraving.font,
        heightMm: engraving.heightMm,
      };
    case 'SOUNDWAVE': {
      const { engravingSourceId, style, segmentStartMs } = engraving;
      const source =
        engravingSourceId === undefined
          ? undefined
          : sources.get(engravingSourceId);
      return {
        ...base,
        engravingSourceId,
        style,
        segmentStartMs,
        sourceName: source?.isDeleted ? undefined : source?.name,
      };
    }
    case 'FINGERPRINT':
      return base;
  }
}

function toWirePlacement({ position, rotation }: Placement): WirePlacement {
  return { position: [...position], rotation: [...rotation] };
}

function toWireEngravingPlacement(
  placement: EngravingPlacement,
): WireEngravingPlacement {
  return { ...toWirePlacement(placement), widthMm: placement.widthMm };
}
