import type { PriceEstimateLine, QuoteStatus } from '@app/contracts';
import type { RingSelection } from '../ring-configuration';
import type { PresetRing } from '../ring-designs/review';
import type { DesignConfig } from '../ring-designs/design-config';

/** A blank and its stones, as chosen in the shop. */
export type ChosenRing = Pick<RingSelection, 'ringVariantId' | 'stones'>;

interface LineBase {
  readonly id: string;
  /** Of a saved design. */
  readonly name?: string;
  readonly quantity: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PresetLine extends PresetRing, LineBase {
  /** The lines of a guest do not say it: they are always PRESET (DES-09). */
  readonly designType?: 'PRESET';
}

/** The quote the customer accepted, or is about to accept with the order. Its price is for one ring and does not follow the price list. */
export interface LineQuote {
  readonly id: string;
  readonly code: string;
  /** As stored: ask `quoteStatusAt` for the one of this moment. */
  readonly status: QuoteStatus;
  readonly validUntil: Date;
  readonly priceVnd: bigint;
  readonly lines: readonly PriceEstimateLine[];
  /** Absent: a workshop makes the blank. */
  readonly approvedVariantId?: string;
  /** `YYYY-MM-DD` */
  readonly expectedCompletionDate: string;
}

type CustomParts = Pick<ChosenRing, 'stones'> &
  Pick<
    DesignConfig,
    'materialId' | 'ringSizeId' | 'engravings' | 'memoryEnabled'
  >;

export interface CustomLine extends LineBase, CustomParts {
  readonly designType: 'CUSTOM';
  /** The blank it was designed from. */
  readonly ringVariantId?: string;
  readonly quote?: LineQuote;
}

/** One ring in a cart. */
export type CartLine = PresetLine | CustomLine;

export function isEngraved({ engravings = [] }: CartLine): boolean {
  return engravings.length > 0;
}

/** Such a ring is changed in its design, not in the cart. */
export function isDesigned(line: CartLine): boolean {
  return line.designType === 'CUSTOM' || isEngraved(line);
}

/** More of the same ring, instead of a second line. What is engraved may be meant for one person. */
export function takesMoreOf(line: CartLine, ring: ChosenRing): boolean {
  return !isDesigned(line) && isSameRing(line, ring);
}

/** A ring somebody gave a name or an engraving is a design worth keeping. */
export function staysAsDesign(line: CartLine): boolean {
  return line.name !== undefined || isDesigned(line);
}

type BlankAndStones = Partial<ChosenRing> & Pick<ChosenRing, 'stones'>;

/** The same blank with the same stones in the same groups, in any order. */
export function isSameRing(a: BlankAndStones, b: BlankAndStones): boolean {
  return ringKey(a) === ringKey(b);
}

function ringKey({ ringVariantId, stones }: BlankAndStones): string {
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
