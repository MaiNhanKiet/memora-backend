import { status as GrpcStatus } from '@grpc/grpc-js';
import { TimeoutError } from 'rxjs';
import {
  OutboxRelay,
  PermanentOutboxError,
  classifyOutboxError,
  nextRetryDelay,
  type OutboxRelayRow,
  type OutboxRelayStore,
} from './outbox-relay';

const NOW = new Date('2026-12-11T00:00:00Z');
const SECOND = 1_000;
const MINUTE = 60 * SECOND;

function grpcError(code: GrpcStatus): Error {
  return Object.assign(new Error(GrpcStatus[code]), { code });
}

interface MemoryRow extends OutboxRelayRow {
  status: 'PENDING' | 'SENT' | 'FAILED';
  attempts: number;
  nextAttemptAt: number;
  sentAt?: Date;
  lastError?: string;
}

/**
 * In-memory store with the claim semantics of the SQL (FOR UPDATE SKIP LOCKED + lease): the claim
 * is atomic and pushes next_attempt_at past the lease, so a second relay never claims a row the
 * first one is still sending.
 */
class MemoryStore implements OutboxRelayStore<MemoryRow> {
  readonly rows = new Map<string, MemoryRow>();
  clock = NOW.getTime();

  add(id: string, patch: Partial<MemoryRow> = {}): MemoryRow {
    const row: MemoryRow = {
      id,
      status: 'PENDING',
      attempts: 0,
      nextAttemptAt: this.clock,
      ...patch,
    };
    this.rows.set(id, row);
    return row;
  }

  claimDue = jest.fn(
    (limit: number, leaseMs: number): Promise<readonly MemoryRow[]> => {
      const due = [...this.rows.values()]
        .filter((r) => r.status === 'PENDING' && r.nextAttemptAt <= this.clock)
        .slice(0, limit);
      for (const row of due) row.nextAttemptAt = this.clock + leaseMs;
      return Promise.resolve(due.map((row) => ({ ...row })));
    },
  );

  markSent = jest.fn((row: MemoryRow, sentAt: Date) => {
    const stored = this.rows.get(row.id);
    if (stored?.status === 'PENDING') {
      stored.status = 'SENT';
      stored.sentAt = sentAt;
    }
    return Promise.resolve();
  });

  markRetry = jest.fn(
    (
      row: MemoryRow,
      retry: { attempts: number; nextAttemptAt: Date; error: string },
    ) => {
      const stored = this.rows.get(row.id);
      if (stored?.status === 'PENDING') {
        stored.attempts = retry.attempts;
        stored.nextAttemptAt = retry.nextAttemptAt.getTime();
        stored.lastError = retry.error;
      }
      return Promise.resolve();
    },
  );

  markFailed = jest.fn(
    (row: MemoryRow, failure: { attempts: number; error: string }) => {
      const stored = this.rows.get(row.id);
      if (stored?.status === 'PENDING') {
        stored.status = 'FAILED';
        stored.attempts = failure.attempts;
        stored.lastError = failure.error;
      }
      return Promise.resolve();
    },
  );

  purgeSentBefore = jest.fn((before: Date) => {
    let deleted = 0;
    for (const [id, row] of this.rows) {
      if (row.status === 'SENT' && row.sentAt && row.sentAt < before) {
        this.rows.delete(id);
        deleted++;
      }
    }
    return Promise.resolve(deleted);
  });
}

function relay(
  store: MemoryStore,
  send: (row: MemoryRow) => Promise<void>,
  extra: { ready?: () => boolean; batchSize?: number } = {},
) {
  const logger = { warn: jest.fn(), error: jest.fn() };
  const instance = new OutboxRelay<MemoryRow>({
    name: 'TestRelay',
    store,
    send,
    logger,
    now: () => new Date(store.clock),
    ...extra,
  });
  return { relay: instance, logger };
}

describe('nextRetryDelay', () => {
  it('grows 30 s x 2^n from the first failure and is capped at 1 hour', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => nextRetryDelay(n))).toEqual([
      30 * SECOND,
      1 * MINUTE,
      2 * MINUTE,
      4 * MINUTE,
      8 * MINUTE,
      16 * MINUTE,
      32 * MINUTE,
      60 * MINUTE,
      60 * MINUTE,
    ]);
    expect(nextRetryDelay(500)).toBe(60 * MINUTE);
  });

  it('accepts another policy', () => {
    expect(nextRetryDelay(3, { baseDelayMs: 10, maxDelayMs: 25 })).toBe(25);
    expect(nextRetryDelay(2, { baseDelayMs: 10, maxDelayMs: 25 })).toBe(20);
  });
});

describe('classifyOutboxError', () => {
  it.each([
    GrpcStatus.UNAVAILABLE,
    GrpcStatus.DEADLINE_EXCEEDED,
    GrpcStatus.RESOURCE_EXHAUSTED,
    GrpcStatus.INTERNAL,
  ])('retries gRPC %s', (code) => {
    expect(classifyOutboxError(grpcError(code))).toBe('TRANSIENT');
  });

  it.each([
    GrpcStatus.INVALID_ARGUMENT,
    GrpcStatus.NOT_FOUND,
    GrpcStatus.FAILED_PRECONDITION,
    GrpcStatus.ALREADY_EXISTS,
  ])('fails gRPC %s at once', (code) => {
    expect(classifyOutboxError(grpcError(code))).toBe('PERMANENT');
  });

  it('retries timeouts and connection errors; fails PermanentOutboxError', () => {
    expect(classifyOutboxError(new TimeoutError())).toBe('TRANSIENT');
    expect(
      classifyOutboxError(
        Object.assign(new Error('connect'), { code: 'ECONNREFUSED' }),
      ),
    ).toBe('TRANSIENT');
    expect(classifyOutboxError(new PermanentOutboxError('no recipient'))).toBe(
      'PERMANENT',
    );
  });
});

describe('OutboxRelay', () => {
  it('marks a delivered row SENT', async () => {
    const store = new MemoryStore();
    store.add('a');
    const send = jest.fn(() => Promise.resolve());
    await relay(store, send).relay.runOnce();
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.rows.get('a')).toMatchObject({ status: 'SENT', sentAt: NOW });
  });

  it('UNAVAILABLE: stays PENDING, attempts grow with a growing delay, FAILED at the 10th', async () => {
    const store = new MemoryStore();
    store.add('a');
    const send = jest.fn(() =>
      Promise.reject(grpcError(GrpcStatus.UNAVAILABLE)),
    );
    const { relay: instance, logger } = relay(store, send);
    const delays: number[] = [];
    for (let attempt = 1; attempt <= 9; attempt++) {
      await instance.runOnce();
      const row = store.rows.get('a');
      expect(row).toMatchObject({ status: 'PENDING', attempts: attempt });
      delays.push(row!.nextAttemptAt - store.clock);
      store.clock = row!.nextAttemptAt;
    }
    expect(delays).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => nextRetryDelay(n)),
    );
    expect(store.rows.get('a')?.lastError).toContain('UNAVAILABLE');
    expect(logger.warn).not.toHaveBeenCalled();

    await instance.runOnce();
    expect(store.rows.get('a')).toMatchObject({
      status: 'FAILED',
      attempts: 10,
    });
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(10);
  });

  it('a permanent error fails the row at once with a warning', async () => {
    const store = new MemoryStore();
    store.add('a');
    const { relay: instance, logger } = relay(store, () =>
      Promise.reject(grpcError(GrpcStatus.INVALID_ARGUMENT)),
    );
    await instance.runOnce();
    expect(store.rows.get('a')).toMatchObject({
      status: 'FAILED',
      attempts: 1,
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('permanent error'),
    );
  });

  it('not ready (target not configured): claims nothing, attempts unchanged', async () => {
    const store = new MemoryStore();
    store.add('a');
    const send = jest.fn(() => Promise.resolve());
    await relay(store, send, { ready: () => false }).relay.runOnce();
    expect(store.claimDue).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(store.rows.get('a')).toMatchObject({
      status: 'PENDING',
      attempts: 0,
    });
  });

  it('never runs two batches of the same relay at once', async () => {
    const store = new MemoryStore();
    store.add('a');
    let release!: () => void;
    const send = jest.fn(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const { relay: instance } = relay(store, send);
    const first = instance.runOnce();
    const second = instance.runOnce();
    await Promise.resolve();
    release();
    await Promise.all([first, second]);
    expect(store.claimDue).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('two relays in parallel never send the same row (claim lease, like SKIP LOCKED)', async () => {
    const store = new MemoryStore();
    for (let i = 0; i < 30; i++) store.add(`row-${i}`);
    const sent: string[] = [];
    const send = async (row: MemoryRow) => {
      await new Promise((resolve) => setImmediate(resolve));
      sent.push(row.id);
    };
    const one = relay(store, send, { batchSize: 7 }).relay;
    const two = relay(store, send, { batchSize: 7 }).relay;
    while ([...store.rows.values()].some((r) => r.status === 'PENDING')) {
      await Promise.all([one.runOnce(), two.runOnce()]);
    }
    expect(sent).toHaveLength(30);
    expect(new Set(sent).size).toBe(30);
  });

  it('stop() waits for the batch in progress, skips its unsent rows and starts no new run', async () => {
    jest.useFakeTimers();
    try {
      const store = new MemoryStore();
      store.add('a');
      store.add('b');
      let release!: () => void;
      const send = jest.fn(
        () => new Promise<void>((resolve) => (release = resolve)),
      );
      const { relay: instance } = relay(store, send);
      instance.start();
      await jest.advanceTimersByTimeAsync(0);
      expect(send).toHaveBeenCalledTimes(1);

      const stopped = instance.stop();
      let done = false;
      void stopped.then(() => (done = true));
      await Promise.resolve();
      expect(done).toBe(false);
      release();
      await stopped;

      // Row a was settled; row b was claimed but not sent: it is due again after the lease.
      expect(store.rows.get('a')?.status).toBe('SENT');
      expect(store.rows.get('b')).toMatchObject({
        status: 'PENDING',
        attempts: 0,
      });
      await jest.advanceTimersByTimeAsync(10 * MINUTE);
      expect(store.claimDue).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenCalledTimes(1);
      expect(store.purgeSentBefore).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('daily purge deletes only SENT rows older than 30 days', async () => {
    const store = new MemoryStore();
    const day = 24 * 60 * MINUTE;
    store.add('old-sent', {
      status: 'SENT',
      sentAt: new Date(store.clock - 31 * day),
    });
    store.add('new-sent', {
      status: 'SENT',
      sentAt: new Date(store.clock - 29 * day),
    });
    store.add('old-failed', { status: 'FAILED' });
    store.add('pending');
    await expect(
      relay(store, () => Promise.resolve()).relay.purgeOnce(),
    ).resolves.toBe(1);
    expect(store.purgeSentBefore).toHaveBeenCalledWith(
      new Date(store.clock - 30 * day),
    );
    expect([...store.rows.keys()].sort()).toEqual([
      'new-sent',
      'old-failed',
      'pending',
    ]);
  });

  it('a failing claim is logged and the loop keeps polling', async () => {
    jest.useFakeTimers();
    try {
      const store = new MemoryStore();
      store.claimDue.mockRejectedValueOnce(new Error('db down'));
      const { relay: instance, logger } = relay(store, () => Promise.resolve());
      instance.start();
      await jest.advanceTimersByTimeAsync(0);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('outbox claim failed'),
      );
      await jest.advanceTimersByTimeAsync(5 * SECOND);
      expect(store.claimDue).toHaveBeenCalledTimes(2);
      await instance.stop();
    } finally {
      jest.useRealTimers();
    }
  });
});
