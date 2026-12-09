/**
 * One-time backfill of `iam.security_audit_events` into `platform.audit_logs` (plan
 * platform-audit-and-configurations B4). Reads the legacy rows (read only) and enqueues each
 * on the `platform-audit` queue with the row id as auditId: the Experience worker inserts with
 * ON CONFLICT DO NOTHING, so running it again never duplicates a row. Experience never reads
 * the `iam` schema.
 *
 *   npm run iam:security-audit:backfill            # dry run: counts only
 *   npm run iam:security-audit:backfill -- --apply # enqueue
 *
 * Needs IAM_DATABASE_URL and QUEUE_REDIS_* (same queue Redis as Experience). Rows older than the
 * audit retention are enqueued too and removed by the next daily purge.
 */
import { config as loadDotenv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { Queue } from 'bullmq';
import { Pool } from 'pg';
import { resolve } from 'node:path';
import { validateQueueRedisEnv } from '@app/config';
import {
  PLATFORM_AUDIT_JOB_NAME,
  PLATFORM_AUDIT_QUEUE,
  platformAuditJobOptions,
  type PlatformAuditJob,
} from '@app/contracts';
import { createBullMqSharedOptions } from '@app/queue';
import { toPlatformAuditJob } from '../src/application/auth/security-audit';
import { PrismaClient } from '../generated/prisma/client';

const IAM_POSTGRES_SCHEMA = 'iam';
const PAGE_SIZE = 500;

loadDotenv({
  path: resolve(__dirname, '../../../.env'),
  override: false,
  quiet: true,
});

export interface LegacySecurityAuditRow {
  readonly id: string;
  readonly userId: string;
  readonly action: string;
  readonly outcome: string;
  readonly metadata: unknown;
  readonly createdAt: Date;
}

/** Legacy JSON metadata as strings (booleans and numbers kept as text; objects dropped). */
export function legacyMetadata(value: unknown): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'string') result[key] = entry;
    else if (typeof entry === 'boolean' || typeof entry === 'number') {
      result[key] = String(entry);
    }
  }
  return result;
}

export function toBackfillJob(row: LegacySecurityAuditRow): PlatformAuditJob {
  return toPlatformAuditJob({
    id: row.id,
    userId: row.userId,
    action: row.action,
    outcome: row.outcome,
    occurredAt: row.createdAt,
    metadata: legacyMetadata(row.metadata),
  });
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const connectionString = process.env.IAM_DATABASE_URL;
  if (typeof connectionString !== 'string' || connectionString.length === 0) {
    throw new Error('IAM_DATABASE_URL is required');
  }
  const queueRedis = apply ? validateQueueRedisEnv(process.env) : undefined;

  const pool = new Pool({
    connectionString,
    max: 2,
    options: `-c search_path=${IAM_POSTGRES_SCHEMA}`,
  });
  const prisma = new PrismaClient({
    adapter: new PrismaPg(pool, { schema: IAM_POSTGRES_SCHEMA }),
  });
  const queue =
    queueRedis === undefined
      ? undefined
      : new Queue(
          PLATFORM_AUDIT_QUEUE,
          createBullMqSharedOptions({ ...queueRedis, role: 'producer' }),
        );

  const perAction = new Map<string, number>();
  let total = 0;
  try {
    let cursor: string | undefined;
    for (;;) {
      const rows = await prisma.securityAuditEvent.findMany({
        orderBy: { id: 'asc' },
        take: PAGE_SIZE,
        ...(cursor === undefined ? {} : { skip: 1, cursor: { id: cursor } }),
      });
      if (rows.length === 0) break;
      const jobs = rows.map(toBackfillJob);
      for (const job of jobs) {
        perAction.set(job.action, (perAction.get(job.action) ?? 0) + 1);
      }
      if (queue !== undefined) {
        await queue.addBulk(
          jobs.map((job) => ({
            name: PLATFORM_AUDIT_JOB_NAME,
            data: job,
            opts: platformAuditJobOptions(job.auditId),
          })),
        );
      }
      total += rows.length;
      cursor = rows[rows.length - 1].id;
    }
  } finally {
    await queue?.close();
    await prisma.$disconnect();
    await pool.end();
  }

  for (const [action, count] of [...perAction.entries()].sort()) {
    console.log(`[iam-security-audit-backfill] ${action}=${count}`);
  }
  console.log(
    apply
      ? `[iam-security-audit-backfill] enqueued=${total}`
      : `[iam-security-audit-backfill] dry run rows=${total} (add --apply to enqueue)`,
  );
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  process.argv[1].replace(/\\/g, '/').endsWith('security-audit-backfill.ts');

if (invokedDirectly) {
  main().catch((error: unknown) => {
    console.error(
      `[iam-security-audit-backfill] failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    process.exitCode = 1;
  });
}
