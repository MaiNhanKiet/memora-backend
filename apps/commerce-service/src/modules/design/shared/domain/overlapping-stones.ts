import type { ConfiguredGemstone } from '../../../shared/ring-configuration';
import type {
  DesignStone,
  Vector,
} from '../../../shared/ring-designs/design-config';

/** Stones that touch do not overlap, whatever the last digit of a computed position says. */
const TOLERANCE_MM = 0.001;

interface PlacedStone {
  /** Index in the list of the design. */
  readonly index: number;
  readonly center: Vector;
  readonly radiusMm: number;
}

/**
 * The entries with a stone nearer to another one than both radii together. The radius is half of the
 * smaller side: a stone never needs less room than that, whatever way it is turned.
 */
export function overlappingStones(
  stones: readonly DesignStone[],
  gemstones: ReadonlyMap<string, ConfiguredGemstone>,
): number[] {
  const placed = stones.flatMap(({ gemstoneId, placements }, index) => {
    const gemstone = gemstones.get(gemstoneId);
    if (!gemstone) return [];
    const radiusMm = Math.min(gemstone.lengthMm, gemstone.widthMm) / 2;
    return placements.map(({ position }): PlacedStone => ({
      index,
      center: position,
      radiusMm,
    }));
  });
  const overlapping = new Set<number>();
  placed.forEach((stone, order) => {
    const isOnAnother = placed
      .slice(0, order)
      .some((other) => overlap(stone, other));
    if (isOnAnother) overlapping.add(stone.index);
  });
  return [...overlapping];
}

function overlap(a: PlacedStone, b: PlacedStone): boolean {
  const distance = Math.hypot(
    a.center[0] - b.center[0],
    a.center[1] - b.center[1],
    a.center[2] - b.center[2],
  );
  return distance + TOLERANCE_MM < a.radiusMm + b.radiusMm;
}
