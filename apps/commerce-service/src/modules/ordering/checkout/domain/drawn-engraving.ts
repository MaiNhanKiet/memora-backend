import { createHash } from 'node:crypto';
import type { CartLine } from '../../../shared/cart-rings/cart-line';
import type { Engraving } from '../../../shared/ring-designs/design-config';

/** An engraving of a cart line with what the machine will engrave. */
export interface DrawnEngraving {
  readonly engraving: Engraving;
  /** Absent for a fingerprint: it is drawn after the deposit. */
  readonly svg?: string;
}

export interface DrawnLine {
  readonly line: CartLine;
  readonly engravings: readonly DrawnEngraving[];
}

/** The fingerprint is taken in the store after the deposit. */
export function isTakenInStore({
  engraving,
}: Pick<DrawnEngraving, 'engraving'>): boolean {
  return (
    engraving.engravingType === 'FINGERPRINT' &&
    engraving.engravingSourceId === undefined
  );
}

/**
 * Stands for everything the customer agrees to: the same rings with the same drawings, in whichever
 * order they were asked for. Undefined without an engraving.
 */
export function engravingToken(
  lines: readonly DrawnLine[],
): string | undefined {
  const shown = lines
    .filter(({ engravings }) => engravings.length > 0)
    .map(({ line, engravings }) => [line.id, engravings] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  if (shown.length === 0) return undefined;
  return createHash('sha256').update(JSON.stringify(shown)).digest('hex');
}
