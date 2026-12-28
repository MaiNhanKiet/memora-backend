import type { RingSelection } from '../../../shared/ring-configuration';
import type { PresetRing } from '../../shared/domain/review';

/** A blank and its stones, as chosen in the shop. */
export type ChosenRing = Pick<RingSelection, 'ringVariantId' | 'stones'>;

/** One Preset ring in a cart. */
export interface CartLine extends PresetRing {
  readonly id: string;
  /** Of a saved design. */
  readonly name?: string;
  readonly quantity: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export function isEngraved({ engravings = [] }: CartLine): boolean {
  return engravings.length > 0;
}

/** More of the same ring, instead of a second line. What is engraved may be meant for one person. */
export function takesMoreOf(line: CartLine, ring: ChosenRing): boolean {
  return !isEngraved(line) && isSameRing(line, ring);
}

/** A ring somebody gave a name or an engraving is a design worth keeping. */
export function staysAsDesign(line: CartLine): boolean {
  return line.name !== undefined || isEngraved(line);
}

/** The same blank with the same stones in the same groups, in any order. */
export function isSameRing(a: ChosenRing, b: ChosenRing): boolean {
  return ringKey(a) === ringKey(b);
}

function ringKey({ ringVariantId, stones }: ChosenRing): string {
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
