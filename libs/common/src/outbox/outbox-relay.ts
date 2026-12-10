import { Logger, type LoggerService } from '@nestjs/common';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { TimeoutError } from 'rxjs';

/**
 * Technical helper for a transactional outbox relay (plan commerce-notification-outbox, E-2,
 * H-1..H-4). The owning service keeps the table, the SQL (claim with FOR UPDATE SKIP LOCKED) and
 * the send; this helper only runs the loop: claim a due batch, send each row, then mark it sent,
 * retry later with a growing delay, or failed. No Prisma and no business rules here.
 */

/** A claimed row: its id and the number of failed attempts so far. */
export interface OutboxRelayRow {
  readonly id: string;
  readonly attempts: number;
}

/** Persistence port supplied by the owning service. */
export interface OutboxRelayStore<Row extends OutboxRelayRow> {
  /**
   * Claims up to `limit` due PENDING rows and hides them from other relays for `leaseMs` (the
   * service locks with FOR UPDATE SKIP LOCKED and pushes the next attempt time past the lease), so
   * two relays never send the same row. A row left unsettled (crash) is due again after the lease.
   */
  claimDue(limit: number, leaseMs: number): Promise<readonly Row[]>;
  markSent(row: Row, sentAt: Date): Promise<void>;
  markRetry(
    row: Row,
    retry: { attempts: number; nextAttemptAt: Date; error: string },
  ): Promise<void>;
  markFailed(
    row: Row,
    failure: { attempts: number; error: string },
  ): Promise<void>;
  /** Deletes SENT rows sent before `before`; returns the number deleted. FAILED rows are kept. */
  purgeSentBefore(before: Date): Promise<number>;
}

export type OutboxErrorKind = 'TRANSIENT' | 'PERMANENT';

/** Thrown by `send` for a row that can never succeed (e.g. recipient not found). */
export class PermanentOutboxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentOutboxError';
  }
}

export interface OutboxRetryPolicy {
  /** Attempts before the row is FAILED. Default 10. */
  readonly maxAttempts: number;
  /** Delay after the first failure. Default 30 s. */
  readonly baseDelayMs: number;
  /** Upper bound of the delay. Default 1 hour. */
  readonly maxDelayMs: number;
}

export const DEFAULT_OUTBOX_RETRY_POLICY: OutboxRetryPolicy = {
  maxAttempts: 10,
  baseDelayMs: 30_000,
  maxDelayMs: 60 * 60_000,
};

/**
 * Delay before the next attempt after `attempts` failed attempts (1 = first failure):
 * base x 2^(attempts - 1), capped (30 s, 1 min, 2 min, 4 min ... 1 hour).
 */
export function nextRetryDelay(
  attempts: number,
  policy: Pick<
    OutboxRetryPolicy,
    'baseDelayMs' | 'maxDelayMs'
  > = DEFAULT_OUTBOX_RETRY_POLICY,
): number {
  const exponent = Math.max(0, Math.floor(attempts) - 1);
  // 2^31 already exceeds any sane cap; avoids Infinity for large attempt counts.
  const delay = policy.baseDelayMs * 2 ** Math.min(exponent, 31);
  return Math.min(delay, policy.maxDelayMs);
}

const TRANSIENT_GRPC = new Set<number>([
  GrpcStatus.UNAVAILABLE,
  GrpcStatus.DEADLINE_EXCEEDED,
  GrpcStatus.RESOURCE_EXHAUSTED,
  GrpcStatus.INTERNAL,
]);

const PERMANENT_GRPC = new Set<number>([
  GrpcStatus.INVALID_ARGUMENT,
  GrpcStatus.NOT_FOUND,
  GrpcStatus.FAILED_PRECONDITION,
  // A dedupe key already used with different content (Experience answers ALREADY_EXISTS).
  GrpcStatus.ALREADY_EXISTS,
]);

function readCode(error: unknown): number | string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }
  const code = error.code;
  return typeof code === 'number' || typeof code === 'string'
    ? code
    : undefined;
}

/**
 * Default classification: gRPC UNAVAILABLE, DEADLINE_EXCEEDED, RESOURCE_EXHAUSTED, INTERNAL, an
 * RxJS timeout and connection errors are transient (retry); INVALID_ARGUMENT, NOT_FOUND,
 * FAILED_PRECONDITION, ALREADY_EXISTS (dedupe conflict) and PermanentOutboxError are permanent
 * (FAILED now). Anything else is retried, bounded by the attempt limit.
 */
export function classifyOutboxError(error: unknown): OutboxErrorKind {
  if (error instanceof PermanentOutboxError) return 'PERMANENT';
  if (error instanceof TimeoutError) return 'TRANSIENT';
  const code = readCode(error);
  if (typeof code === 'number') {
    if (PERMANENT_GRPC.has(code)) return 'PERMANENT';
    if (TRANSIENT_GRPC.has(code)) return 'TRANSIENT';
  }
  // Connection errors (ECONNREFUSED, ECONNRESET ...) and anything unknown: retry.
  return 'TRANSIENT';
}

/** Short, non-sensitive description stored in last_error (name, gRPC code, message). */
export function describeOutboxError(error: unknown): string {
  if (!(error instanceof Error)) return 'UnknownError';
  const code = readCode(error);
  const codeText =
    typeof code === 'number' && GrpcStatus[code] !== undefined
      ? ` ${GrpcStatus[code]}`
      : code !== undefined
        ? ` ${String(code)}`
        : '';
  return `${error.name}${codeText}: ${error.message}`.slice(0, 500);
}

export interface OutboxRelayOptions<Row extends OutboxRelayRow> {
  /** Name used in logs. */
  readonly name: string;
  readonly store: OutboxRelayStore<Row>;
  /** Delivers one row. Throws on failure (classified with `classify`). */
  readonly send: (row: Row) => Promise<void>;
  /**
   * False while the target is not configured: the run claims nothing, so rows stay PENDING
   * without using attempts. Default always true.
   */
  readonly ready?: () => boolean;
  /** Overrides the default error classification. */
  readonly classify?: (error: unknown) => OutboxErrorKind;
  readonly retry?: Partial<OutboxRetryPolicy>;
  /** Rows per claim. Default 20. */
  readonly batchSize?: number;
  /** How long a claimed row stays hidden from other relays. Default 5 minutes. */
  readonly leaseMs?: number;
  /** Wait between runs when the last batch was not full. Default 5 s. */
  readonly pollIntervalMs?: number;
  /** Delay of the first run after start. Default 0. */
  readonly firstRunDelayMs?: number;
  /** Interval of the purge hook. Default 24 hours. */
  readonly purgeIntervalMs?: number;
  /** Delay of the first purge after start. Default 1 minute. */
  readonly firstPurgeDelayMs?: number;
  /** SENT rows older than this are purged. Default 30 days. */
  readonly sentRetentionMs?: number;
  readonly now?: () => Date;
  readonly logger?: Pick<LoggerService, 'warn' | 'error'>;
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * Timer loop of an outbox relay. `start()` on application bootstrap, `await stop()` on module
 * destroy: no new run starts after stop, and stop waits for the run in progress. Two runs of
 * the same relay never overlap.
 */
export class OutboxRelay<Row extends OutboxRelayRow> {
  private readonly policy: OutboxRetryPolicy;
  private readonly logger: Pick<LoggerService, 'warn' | 'error'>;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly pollIntervalMs: number;
  private readonly purgeIntervalMs: number;
  private readonly sentRetentionMs: number;
  private readonly now: () => Date;
  private runTimer?: NodeJS.Timeout;
  private purgeTimer?: NodeJS.Timeout;
  private running?: Promise<number>;
  private purging?: Promise<number>;
  private started = false;
  private stopped = false;

  constructor(private readonly options: OutboxRelayOptions<Row>) {
    this.policy = { ...DEFAULT_OUTBOX_RETRY_POLICY, ...options.retry };
    this.logger = options.logger ?? new Logger(options.name);
    this.batchSize = options.batchSize ?? 20;
    this.leaseMs = options.leaseMs ?? 5 * 60_000;
    this.pollIntervalMs = options.pollIntervalMs ?? 5_000;
    this.purgeIntervalMs = options.purgeIntervalMs ?? DAY_MS;
    this.sentRetentionMs = options.sentRetentionMs ?? 30 * DAY_MS;
    this.now = options.now ?? (() => new Date());
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    this.scheduleRun(this.options.firstRunDelayMs ?? 0);
    this.schedulePurge(this.options.firstPurgeDelayMs ?? 60_000);
  }

  /** Stops the timers and waits for the run and purge in progress. */
  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.runTimer);
    clearTimeout(this.purgeTimer);
    await Promise.allSettled([this.running, this.purging]);
  }

  /**
   * One run: claims a due batch and settles each row. Returns the number of rows claimed (a full
   * batch means more rows may be due). Joins the run in progress instead of starting a second.
   */
  runOnce(): Promise<number> {
    if (this.running) return this.running;
    const run = this.drain().finally(() => {
      this.running = undefined;
    });
    this.running = run;
    return run;
  }

  /** Purge hook: deletes SENT rows older than the retention. Never overlaps itself. */
  purgeOnce(): Promise<number> {
    if (this.purging) return this.purging;
    const before = new Date(this.now().getTime() - this.sentRetentionMs);
    const purge = this.options.store.purgeSentBefore(before).finally(() => {
      this.purging = undefined;
    });
    this.purging = purge;
    return purge;
  }

  private async drain(): Promise<number> {
    if (this.stopped || !(this.options.ready?.() ?? true)) return 0;
    const rows = await this.options.store.claimDue(
      this.batchSize,
      this.leaseMs,
    );
    for (const row of rows) {
      // Unsettled rows become due again once their lease ends; attempts are not used.
      if (this.stopped) break;
      await this.settle(row);
    }
    return rows.length;
  }

  private async settle(row: Row): Promise<void> {
    let failure: unknown;
    try {
      await this.options.send(row);
    } catch (error: unknown) {
      failure = error;
    }
    try {
      if (failure === undefined) {
        await this.options.store.markSent(row, this.now());
        return;
      }
      const attempts = row.attempts + 1;
      const kind = (this.options.classify ?? classifyOutboxError)(failure);
      const error = describeOutboxError(failure);
      if (kind === 'PERMANENT' || attempts >= this.policy.maxAttempts) {
        await this.options.store.markFailed(row, { attempts, error });
        this.logger.warn(
          `${this.options.name}: outbox row ${row.id} FAILED after ${attempts} attempt(s) (${kind === 'PERMANENT' ? 'permanent error' : 'attempts exhausted'}: ${errorType(failure)})`,
        );
        return;
      }
      await this.options.store.markRetry(row, {
        attempts,
        nextAttemptAt: new Date(
          this.now().getTime() + nextRetryDelay(attempts, this.policy),
        ),
        error,
      });
    } catch (error: unknown) {
      // The row stays PENDING and is claimed again after its lease.
      this.logger.error(
        `${this.options.name}: could not settle outbox row ${row.id} (${errorType(error)})`,
      );
    }
  }

  private scheduleRun(delay: number): void {
    if (this.stopped) return;
    this.runTimer = setTimeout(() => void this.tick(), delay);
    this.runTimer.unref();
  }

  private async tick(): Promise<void> {
    let claimed = 0;
    try {
      claimed = await this.runOnce();
    } catch (error: unknown) {
      this.logger.error(
        `${this.options.name}: outbox claim failed (${errorType(error)})`,
      );
    }
    this.scheduleRun(claimed >= this.batchSize ? 0 : this.pollIntervalMs);
  }

  private schedulePurge(delay: number): void {
    if (this.stopped) return;
    this.purgeTimer = setTimeout(() => void this.purgeTick(), delay);
    this.purgeTimer.unref();
  }

  private async purgeTick(): Promise<void> {
    try {
      await this.purgeOnce();
    } catch (error: unknown) {
      this.logger.error(
        `${this.options.name}: outbox purge failed (${errorType(error)})`,
      );
    }
    this.schedulePurge(this.purgeIntervalMs);
  }
}

function errorType(error: unknown): string {
  if (!(error instanceof Error)) return 'UnknownError';
  const code = readCode(error);
  return typeof code === 'number' && GrpcStatus[code] !== undefined
    ? `${error.name} ${GrpcStatus[code]}`
    : error.name;
}
