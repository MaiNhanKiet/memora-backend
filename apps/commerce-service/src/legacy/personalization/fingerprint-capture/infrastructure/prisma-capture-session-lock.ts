import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { CaptureSessionLock } from '../application/capture-session-lock';

/** Covers the bounded device publish (2 s per channel) with a margin. */
const LOCK_TRANSACTION_TIMEOUT_MS = 15_000;

/**
 * A transaction-scoped Postgres advisory lock keyed by the session id. The transaction is
 * only the lock holder: `work` writes through its own connections, and the lock is released
 * on commit or rollback, so a crash can never leave it held.
 */
@Injectable()
export class PrismaCaptureSessionLock implements CaptureSessionLock {
  constructor(private readonly prisma: LegacyPrismaService) {}

  runExclusive<T>(sessionId: string, work: () => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`capture-next:${sessionId}`}, 0))`;
        return work();
      },
      {
        timeout: LOCK_TRANSACTION_TIMEOUT_MS,
        maxWait: LOCK_TRANSACTION_TIMEOUT_MS,
      },
    );
  }
}
