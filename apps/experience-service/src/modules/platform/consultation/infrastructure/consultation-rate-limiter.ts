import { Injectable } from '@nestjs/common';
import { ConsultationRateLimiter } from '../application/consultation.ports';

/** D-AI-05: 20 messages / 10 min and 200 / day per owner (customer or guest session). */
export const CONSULTATION_RATE_LIMITS = {
  shortWindowSeconds: 600,
  shortWindowMax: 20,
  dayWindowSeconds: 86_400,
  dayMax: 200,
} as const;

/** Atomic counter with an expiry; the Redis adapter is `RedisCounterStore`. */
export abstract class CounterStore {
  /** Increments `key` (created with `ttlSeconds` when new) and returns the new count. */
  abstract increment(key: string, ttlSeconds: number): Promise<number>;
}

const KEY_PREFIX = 'memora:experience:consultation:rl';

/**
 * Fixed-window counters, one per window length. A rejected message still counts,
 * so retrying in a loop cannot slip through. Rejects when either window is full.
 */
@Injectable()
export class WindowedConsultationRateLimiter extends ConsultationRateLimiter {
  constructor(private readonly store: CounterStore) {
    super();
  }

  async tryConsume(
    ownerKey: string,
    nowMs: number = Date.now(),
  ): Promise<boolean> {
    const limits = CONSULTATION_RATE_LIMITS;
    const shortBucket = Math.floor(nowMs / 1000 / limits.shortWindowSeconds);
    const dayBucket = Math.floor(nowMs / 1000 / limits.dayWindowSeconds);
    const shortCount = await this.store.increment(
      `${KEY_PREFIX}:10m:${ownerKey}:${shortBucket}`,
      limits.shortWindowSeconds,
    );
    const dayCount = await this.store.increment(
      `${KEY_PREFIX}:day:${ownerKey}:${dayBucket}`,
      limits.dayWindowSeconds,
    );
    return shortCount <= limits.shortWindowMax && dayCount <= limits.dayMax;
  }
}
