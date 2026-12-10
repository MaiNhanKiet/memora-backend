import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

/** How long a successful guest order sync answers a replay of its requestId. */
export const GUEST_ORDER_SYNC_REPLAY_TTL_SECONDS = 24 * 60 * 60;

const SYNC_PREFIX = 'iam:guest-order-sync:';

/**
 * Plan `iam-guest-order-sync`: remembers which identity a user's sync request
 * linked, keyed by user id and sha256(requestId), so repeating the same request
 * after success answers 200 instead of 409. Not a source of truth: the link
 * itself lives in `iam.customer_identities`.
 */
@Injectable()
export class RedisGuestOrderSyncStore {
  constructor(private readonly redis: RedisService) {}

  async remember(
    userId: string,
    requestId: string,
    customerIdentityId: string,
  ): Promise<void> {
    await this.redis
      .getClient()
      .set(
        syncKey(userId, requestId),
        customerIdentityId,
        'EX',
        GUEST_ORDER_SYNC_REPLAY_TTL_SECONDS,
      );
  }

  /** The identity a previous successful request linked, or null. */
  recall(userId: string, requestId: string): Promise<string | null> {
    return this.redis.getClient().get(syncKey(userId, requestId));
  }
}

function syncKey(userId: string, requestId: string): string {
  const hashed = createHash('sha256').update(requestId).digest('hex');
  return `${SYNC_PREFIX}${userId}:${hashed}`;
}
