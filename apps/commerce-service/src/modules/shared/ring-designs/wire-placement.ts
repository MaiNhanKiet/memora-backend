import type {
  EngravingPlacement as WireEngravingPlacement,
  StonePlacement as WireStonePlacement,
} from '@app/contracts';
import type { EngravingPlacement, Placement } from './design-config';

export function toWirePlacement({
  position,
  rotation,
}: Placement): WireStonePlacement {
  return { position: [...position], rotation: [...rotation] };
}

export function toWireEngravingPlacement(
  placement: EngravingPlacement,
): WireEngravingPlacement {
  return { ...toWirePlacement(placement), widthMm: placement.widthMm };
}
