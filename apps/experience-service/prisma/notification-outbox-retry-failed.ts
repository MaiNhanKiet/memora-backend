/**
 * Reprocess FAILED rows of `platform.notification_outbox` (plan notification-realtime-push
 * section 8). A row is FAILED after 10 dispatch attempts (Redis or queue down for a long time).
 * With --apply every selected FAILED row goes back to PENDING with attempts = 0 and is due now;
 * the running Experience dispatcher then performs it. Performing a row twice is harmless: a
 * realtime signal is a hint and a queued job uses the delivery id as job id.
 *
 *   npm run experience:notification-outbox:retry-failed                        # dry run: counts only
 *   npm run experience:notification-outbox:retry-failed -- --apply             # requeue all FAILED rows
 *   npm run experience:notification-outbox:retry-failed -- --apply --kind=ENQUEUE_EMAIL --limit=500
 *
 * Needs EXPERIENCE_DATABASE_URL. Rows are printed as counts per kind and last error only (no payload).
 */
import { config as loadDotenv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { resolve } from 'node:path';
import { toExperiencePoolConnectionString } from '@app/config';
import { PrismaClient } from '../generated/prisma/client';

const OUTBOX_KINDS = [
  'PUBLISH_CREATED',
  'PUBLISH_STATE',
  'ENQUEUE_EMAIL',
  'ENQUEUE_PUSH',
] as const;
const DEFAULT_LIMIT = 10_000;

loadDotenv({
  path: resolve(__dirname, '../../../.env'),
  override: false,
  quiet: true,
});

export interface RetryFailedOptions {
  readonly apply: boolean;
  readonly kind: (typeof OUTBOX_KINDS)[number] | undefined;
  readonly limit: number;
}

export function parseRetryFailedArgs(
  argv: readonly string[],
): RetryFailedOptions {
  let kind: RetryFailedOptions['kind'];
  let limit = DEFAULT_LIMIT;
  for (const arg of argv) {
    if (arg.startsWith('--kind=')) {
      const value = arg.slice('--kind='.length);
      if (!(OUTBOX_KINDS as readonly string[]).includes(value)) {
        throw new Error(`--kind must be one of ${OUTBOX_KINDS.join(', ')}`);
      }
      kind = value as RetryFailedOptions['kind'];
    } else if (arg.startsWith('--limit=')) {
      limit = Number(arg.slice('--limit='.length));
      if (!Number.isInteger(limit) || limit < 1 || limit > 100_000) {
        throw new Error('--limit must be an integer 1..100000');
      }
    }
  }
  return { apply: argv.includes('--apply'), kind, limit };
}

async function main(): Promise<void> {
  const options = parseRetryFailedArgs(process.argv.slice(2));
  const url = process.env.EXPERIENCE_DATABASE_URL;
  if (typeof url !== 'string' || url.length === 0) {
    throw new Error('EXPERIENCE_DATABASE_URL is required');
  }
  const pool = new Pool({
    connectionString: toExperiencePoolConnectionString(url),
    max: 2,
    application_name: 'notification-outbox-retry-failed',
  });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  const where = {
    status: 'FAILED',
    ...(options.kind !== undefined && { kind: options.kind }),
  };
  try {
    const rows = await prisma.notification_outbox.findMany({
      where,
      orderBy: { created_at: 'asc' },
      take: options.limit,
      select: { id: true, kind: true, last_error: true },
    });
    const groups = new Map<string, number>();
    for (const row of rows) {
      const key = `${row.kind} last_error=${row.last_error ?? '-'}`;
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    for (const [key, count] of [...groups.entries()].sort()) {
      console.log(`[notification-outbox-retry-failed] ${key}: ${count}`);
    }
    if (!options.apply) {
      console.log(
        `[notification-outbox-retry-failed] dry run: ${rows.length} FAILED rows (add --apply to requeue)`,
      );
      return;
    }
    const { count } = await prisma.notification_outbox.updateMany({
      where: { ...where, id: { in: rows.map((row) => row.id) } },
      data: {
        status: 'PENDING',
        attempts: 0,
        available_at: new Date(),
        locked_by: null,
        locked_until: null,
      },
    });
    console.log(`[notification-outbox-retry-failed] requeued=${count}`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  process.argv[1]
    .replace(/\\/g, '/')
    .endsWith('notification-outbox-retry-failed.ts');

if (invokedDirectly) {
  main().catch((error: unknown) => {
    console.error(
      `[notification-outbox-retry-failed] failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    process.exitCode = 1;
  });
}
