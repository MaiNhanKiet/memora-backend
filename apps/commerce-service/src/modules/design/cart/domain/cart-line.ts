import type { RingSelection } from '../../../shared/ring-configuration';

/** One Preset ring in a cart. */
export interface CartLine extends RingSelection {
  readonly id: string;
  readonly quantity: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** The same blank with the same stones in the same groups, in any order. */
export function isSameRing(a: RingSelection, b: RingSelection): boolean {
  return ringKey(a) === ringKey(b);
}

function ringKey({ ringVariantId, stones }: RingSelection): string {
  const quantities = new Map<string, number>();
  for (const { positionCode, gemstoneId, quantity } of stones) {
    const key = JSON.stringify([positionCode, gemstoneId]);
    quantities.set(key, (quantities.get(key) ?? 0) + quantity);
  }
  return JSON.stringify([ringVariantId, [...quantities].sort(byKey)]);
}

function byKey([a]: [string, number], [b]: [string, number]): number {
  return a < b ? -1 : 1;
}
