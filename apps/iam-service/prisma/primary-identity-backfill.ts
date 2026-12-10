/**
 * One-time backfill (decision 10/12/2026, hướng A): give a primary customer identity to every
 * ACTIVE, email-verified CUSTOMER account that has none, with the exact rule IAM applies when it
 * issues a session (`CustomerIdentityRepository.ensurePrimaryForAccount`, plan
 * iam-primary-customer-identity changed by iam-guest-order-sync):
 * - a self-registered account whose email has an ACTIVE, verified, unlinked guest identity is
 *   left pending guest order sync (never linked here);
 * - any other account gets a new primary identity.
 * Accounts that signed in only before session-time provisioning shipped (09/12) and have only
 * refreshed since are the target. Running it again changes nothing (an existing primary wins).
 *
 *   npm run iam:primary-identity:backfill            # dry run: lists what would happen
 *   npm run iam:primary-identity:backfill -- --apply # create the identities
 *
 * Needs IAM_DATABASE_URL. Prints user ids only (no email). The security audit event of a
 * session-time creation is not emitted here; the script output is the record.
 */
import { config as loadDotenv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { PrismaClient } from '../generated/prisma/client';
import { CustomerIdentityRepository } from '../src/repositories/customer-identity.repository';
import type { PrismaService } from '../src/persistence/prisma/prisma.service';

const IAM_POSTGRES_SCHEMA = 'iam';

loadDotenv({
  path: resolve(__dirname, '../../../.env'),
  override: false,
  quiet: true,
});

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const connectionString = process.env.IAM_DATABASE_URL;
  if (typeof connectionString !== 'string' || connectionString.length === 0) {
    throw new Error('IAM_DATABASE_URL is required');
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
    const candidates = await prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        emailVerifiedAt: { not: null },
        userRoles: { some: { revokedAt: null, role: { code: 'CUSTOMER' } } },
        customerIdentities: { none: { isPrimaryForUser: true } },
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        emailVerifiedAt: true,
        createdByUserId: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    console.log(
      `${apply ? 'APPLY' : 'DRY RUN'}: ${candidates.length} CUSTOMER account(s) without a primary identity`,
    );
    // The repository only uses the Prisma client API, the same one PrismaService extends.
    const identities = new CustomerIdentityRepository(
      prisma as unknown as PrismaService,
    );
    const counts = { created: 0, existing: 0, pending_guest_sync: 0 };
    for (const user of candidates) {
      if (user.emailVerifiedAt === null) continue;
      if (!apply) {
        console.log(`  would provision user=${user.id}`);
        continue;
      }
      const result = await identities.ensurePrimaryForAccount({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        emailVerifiedAt: user.emailVerifiedAt,
        deferToGuestSync: user.createdByUserId === null,
        newIdentityId: randomUUID(),
      });
      counts[result.kind] += 1;
      console.log(`  user=${user.id} -> ${result.kind}`);
    }
    if (apply) console.log('Result:', JSON.stringify(counts));
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
