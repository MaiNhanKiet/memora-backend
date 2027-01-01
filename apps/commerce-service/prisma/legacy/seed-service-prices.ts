/**
 * Seeds only the after-sales SERVICE price items (backlog 0.14, MF04 §4.6). Safe on a live
 * database: it touches nothing but these three codes, and a code that already has an ACTIVE
 * price version is left alone, so a price a Manager changed later is never overwritten.
 *
 * Kept as history of the old database `memora`; it is no longer an npm script.
 * Do NOT run the full `seed.ts` on a live database: it creates test templates and test prices.
 */
import { config as loadDotenv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PrismaClient, Prisma } from '../../generated/legacy/client';

loadDotenv({
  path: resolve(__dirname, '../../../../.env'),
  override: false,
  quiet: true,
});

/** Fixed per-service prices in VND (MF04 §4.6, chốt 2026-12-04). */
export const SERVICE_PRICES: ReadonlyArray<{ code: string; amount: number }> = [
  { code: 'SERVICE_POLISH', amount: 150000 },
  { code: 'SERVICE_RESIZE', amount: 300000 },
  { code: 'SERVICE_STONE_TIGHTEN', amount: 200000 },
];

async function main(): Promise<void> {
  const connectionString = process.env.COMMERCE_DATABASE_URL;
  if (!connectionString) {
    throw new Error('COMMERCE_DATABASE_URL is required');
  }
  const pool = new Pool({
    connectionString,
    max: 1,
    options: '-c search_path=pricing,public',
  });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    for (const { code, amount } of SERVICE_PRICES) {
      await prisma.$transaction(async (tx) => {
        let item = await tx.price_items.findUnique({ where: { code } });
        if (item === null) {
          item = await tx.price_items.create({
            data: {
              id: randomUUID(),
              code,
              price_type: 'SERVICE',
              status: 'ACTIVE',
            },
          });
          console.log(`[service-prices] created price item ${code}`);
        } else if (item.price_type !== 'SERVICE') {
          throw new Error(`${code} exists with price_type ${item.price_type}`);
        }

        const active = await tx.price_versions.findFirst({
          where: { price_item_id: item.id, status: 'ACTIVE' },
        });
        if (active !== null) {
          console.log(
            `[service-prices] ${code} already has an ACTIVE price (${active.amount.toString()} ${active.currency}); unchanged`,
          );
          return;
        }

        const last = await tx.price_versions.findFirst({
          where: { price_item_id: item.id },
          orderBy: { version_no: 'desc' },
        });
        await tx.price_versions.create({
          data: {
            id: randomUUID(),
            price_item_id: item.id,
            version_no: (last?.version_no ?? 0) + 1,
            amount: new Prisma.Decimal(amount),
            currency: 'VND',
            status: 'ACTIVE',
            source_type: 'MANUAL',
            effective_from: new Date(),
            review_note: 'Seeded from MF04 §4.6 service price list',
          },
        });
        console.log(`[service-prices] ${code} = ${amount} VND (ACTIVE)`);
      });
    }
    console.log('[service-prices] done');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error('[service-prices] failed:', err);
  process.exit(1);
});
