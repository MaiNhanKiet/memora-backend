import type { PrismaClient } from '../../../generated/prisma/client';

type IamDatabaseProbe = {
  readonly database: string;
  readonly schema: string | null;
  readonly isV3: boolean;
  readonly isLegacy: boolean;
};

/**
 * Checks what the connection really points at before IAM reads or writes: the V3 `iam`
 * tables, not the old MEMORA database (which has `customer_identities`). Returns the
 * database name for the boot log.
 */
export async function assertIamV3Database(
  prisma: Pick<PrismaClient, '$queryRaw'>,
  expectedSchema: string,
): Promise<string> {
  const [probe] = await prisma.$queryRaw<IamDatabaseProbe[]>`
    SELECT current_database()::text AS "database",
           current_schema()::text AS "schema",
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'iam' AND table_name = 'users'
               AND column_name = 'account_type'
           ) AS "isV3",
           to_regclass('iam.customer_identities') IS NOT NULL AS "isLegacy"
  `;
  if (probe === undefined || probe.schema !== expectedSchema) {
    throw new Error(`IAM must use the PostgreSQL schema "${expectedSchema}"`);
  }
  if (probe.isLegacy) {
    throw new Error(
      `Database "${probe.database}" is the old MEMORA database; IAM V3 needs a V3 database`,
    );
  }
  if (!probe.isV3) {
    throw new Error(
      `Database "${probe.database}" has no IAM V3 tables; run npm run prisma:iam:migrate:deploy`,
    );
  }
  return probe.database;
}
