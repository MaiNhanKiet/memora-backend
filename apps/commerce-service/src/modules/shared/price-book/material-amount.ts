import { Prisma } from '../../../../generated/prisma/client';

/** Weight × price per gram, rounded half up to 1 VND (PRI-04). */
export function materialAmount(
  weightG: Prisma.Decimal | string,
  pricePerGramVnd: bigint,
): bigint {
  const amount = new Prisma.Decimal(weightG)
    .mul(pricePerGramVnd.toString())
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
  return BigInt(amount.toFixed(0));
}
