import type { PriceEstimateLine, PricedEngravingType } from '@app/contracts';

export interface RingPrice {
  readonly lines: readonly PriceEstimateLine[];
  readonly totalVnd: bigint;
}

/**
 * The price of a ring with one engraving of this type less. One line holds the fee of all engravings
 * of a type; a ring whose price never named the fee keeps its price.
 */
export function priceWithout(
  { lines, totalVnd }: RingPrice,
  engravingType: PricedEngravingType,
): RingPrice {
  const index = lines.findIndex(
    (line) => line.kind === 'ENGRAVING' && line.engravingType === engravingType,
  );
  if (index < 0) return { lines, totalVnd };
  const fee = lines[index];
  const unitVnd = BigInt(fee.unitPriceVnd);
  const rest =
    fee.quantity > 1
      ? [
          {
            ...fee,
            quantity: fee.quantity - 1,
            subtotalVnd: String(BigInt(fee.subtotalVnd) - unitVnd),
          },
        ]
      : [];
  return {
    lines: lines.toSpliced(index, 1, ...rest),
    totalVnd: totalVnd - unitVnd,
  };
}
