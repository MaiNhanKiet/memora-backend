import type { GemstoneOrigin, PriceEstimateLine } from '@app/contracts';

/** A stone that can take the place of the missing one. */
export interface Substitute {
  readonly gemstoneId: string;
  readonly sku: string;
  readonly name: string;
  readonly gemstoneType: string;
  readonly origin: GemstoneOrigin;
  readonly shape: string;
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly color: string;
  readonly glbAssetId?: string;
  /** 0 or less. */
  readonly differenceVnd: bigint;
  readonly ringPriceVnd: bigint;
}

/** The missing stones of one position of a ring. */
export interface MissingStone {
  readonly gemstoneId: string;
  readonly positionCode: string;
  readonly quantity: number;
}

export interface PricedStone {
  readonly gemstoneId: string;
  readonly name: string;
  /** Of one stone, now. */
  readonly unitVnd: bigint;
  readonly priceVersionId: string;
}

/** The line that holds the price of the missing stones. */
function lineOf(
  lines: readonly PriceEstimateLine[],
  { gemstoneId, positionCode }: MissingStone,
): PriceEstimateLine | undefined {
  return lines.find(
    (line) =>
      line.kind === 'GEMSTONE' &&
      line.gemstoneId === gemstoneId &&
      (line.positionCodes?.includes(positionCode) ?? true),
  );
}

/**
 * What the ring costs less with another stone, 0 or a negative amount: the shop pays for a dearer
 * one. 0 too when the price of the missing stone is not known.
 */
export function priceDifference(
  lines: readonly PriceEstimateLine[],
  missing: MissingStone,
  stone: Pick<PricedStone, 'unitVnd'>,
): bigint {
  const line = lineOf(lines, missing);
  if (!line) return 0n;
  const difference = stone.unitVnd - BigInt(line.unitPriceVnd);
  return difference < 0n ? difference * BigInt(missing.quantity) : 0n;
}

/** The lines of the ring after the swap; they add up to the old total plus `priceDifference`. */
export function swapLines(
  lines: readonly PriceEstimateLine[],
  missing: MissingStone,
  stone: PricedStone,
): PriceEstimateLine[] {
  const old = lineOf(lines, missing);
  if (!old) return [...lines];
  const oldUnitVnd = BigInt(old.unitPriceVnd);
  const isDearer = stone.unitVnd > oldUnitVnd;
  const unitVnd = isDearer ? oldUnitVnd : stone.unitVnd;
  const swapped: PriceEstimateLine = {
    kind: 'GEMSTONE',
    label: stone.name,
    // The amount of a dearer stone is not the one of the price list.
    priceVersionId: isDearer ? undefined : stone.priceVersionId,
    quantity: missing.quantity,
    unitPriceVnd: String(unitVnd),
    subtotalVnd: String(unitVnd * BigInt(missing.quantity)),
    gemstoneId: stone.gemstoneId,
    positionCodes: [missing.positionCode],
  };
  const left = old.quantity - missing.quantity;
  // The same stone in other positions stays.
  const rest: PriceEstimateLine = {
    ...old,
    quantity: left,
    subtotalVnd: String(oldUnitVnd * BigInt(left)),
    positionCodes: old.positionCodes?.filter(
      (code) => code !== missing.positionCode,
    ),
  };
  return lines.flatMap((line) => {
    if (line !== old) return [line];
    return left > 0 ? [rest, swapped] : [swapped];
  });
}

/** `design_snapshot.stones` of one position: `SKU xN`, joined with commas. */
export function swapSnapshotStone(
  written: string,
  quantity: number,
  oldSku: string,
  newSku: string,
): string {
  const stones = written.split(', ');
  const index = stones.indexOf(`${oldSku} x${quantity}`);
  return stones
    .map((stone, i) => (i === index ? `${newSku} x${quantity}` : stone))
    .join(', ');
}
