import { config as loadDotenv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { resolve } from 'node:path';
import { PrismaClient } from '../generated/prisma/client';
import { seedIamCatalog } from './iam-catalog.seed';

const IAM_POSTGRES_SCHEMA = 'iam';

loadDotenv({
  path: resolve(__dirname, '../../../.env'),
  override: false,
  quiet: true,
});

async function main(): Promise<void> {
  const connectionString = process.env.IAM_DATABASE_URL;
  if (typeof connectionString !== 'string' || connectionString.length === 0) {
    throw new Error('IAM_DATABASE_URL is required to seed IAM');
  }

  const pool = new Pool({
    connectionString,
    max: 2,
    options: `-c search_path=${IAM_POSTGRES_SCHEMA}`,
  });
  const prisma = new PrismaClient({
    adapter: new PrismaPg(pool, { schema: IAM_POSTGRES_SCHEMA }),
  });

  try {
    const [probe] = await prisma.$queryRaw<{ isLegacy: boolean }[]>`
      SELECT to_regclass('iam.customer_identities') IS NOT NULL AS "isLegacy"
    `;
    if (probe?.isLegacy !== false) {
      throw new Error('this is the old MEMORA database; the V3 seed stops');
    }
    const result = await seedIamCatalog(prisma);
    console.log(
      `[iam-seed] roles=${result.roles} permissions_created=${result.permissionsCreated.length} permissions_updated=${result.permissionsUpdated} grants_created=${result.grantsCreated}`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    `[iam-seed] failed${error instanceof Error ? `: ${error.message}` : ''}`,
  );
  process.exitCode = 1;
});
