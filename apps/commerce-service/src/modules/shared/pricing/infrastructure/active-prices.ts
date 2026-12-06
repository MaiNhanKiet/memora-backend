import type { Prisma } from '../../../../../generated/prisma/client';

export function activeAt(at: Date) {
  return {
    status: 'ACTIVE',
    AND: [
      { OR: [{ effective_from: null }, { effective_from: { lte: at } }] },
      { OR: [{ effective_to: null }, { effective_to: { gt: at } }] },
    ],
  };
}

export async function findActiveCertifiedGemstonePriceVersions(
  db: Prisma.TransactionClient,
  ids: readonly string[],
  at: Date,
): Promise<
  {
    id: string;
    amount: Prisma.Decimal;
    price_items: { certified_gemstone_id: string | null };
  }[]
> {
  if (ids.length === 0) return [];
  return db.price_versions.findMany({
    where: {
      ...activeAt(at),
      currency: 'VND',
      price_items: {
        certified_gemstone_id: { in: [...ids] },
        price_type: 'CERTIFIED_GEMSTONE',
        status: 'ACTIVE',
      },
    },
    select: {
      id: true,
      amount: true,
      price_items: { select: { certified_gemstone_id: true } },
    },
  });
}
