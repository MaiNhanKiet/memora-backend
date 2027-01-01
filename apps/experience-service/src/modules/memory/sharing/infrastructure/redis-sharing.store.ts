import { Logger, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import type { QueueRedisEnv } from '@app/config';
import { MEMORY_REASONS } from '@app/contracts';
import {
  createQueueRedisConnectionOptions,
  standaloneRedisConnection,
} from '@app/queue';
import { memoryOutage } from '../../shared/application/memory-errors';
import type { SharingStore, Try } from '../application/sharing-store.port';

const KEY_PREFIX = 'memora:experience:memory:';

/** Answers the tries that are left, or minus the time until the lock ends. */
const TAKE_TRY = `
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
if count >= tonumber(ARGV[1]) then
  return -math.max(redis.call('PTTL', KEYS[1]), 1)
end
count = redis.call('INCR', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return tonumber(ARGV[1]) - count`;

export class RedisSharingStore implements SharingStore, OnModuleDestroy {
  private readonly redis?: Redis;

  constructor(options?: QueueRedisEnv) {
    if (!options) return;
    this.redis = new Redis({
      ...standaloneRedisConnection(
        createQueueRedisConnectionOptions({ ...options, role: 'producer' }),
      ),
      enableOfflineQueue: true,
      connectTimeout: 1500,
      commandTimeout: 2000,
    });
    const logger = new Logger(RedisSharingStore.name);
    this.redis.on('error', (error: Error) =>
      logger.warn(`Memory sharing Redis: ${error.name}`),
    );
  }

  async takeTry(key: string, max: number, lockMs: number): Promise<Try> {
    const answer = await this.run((redis) =>
      redis.eval(TAKE_TRY, 1, KEY_PREFIX + key, max, lockMs),
    );
    const left = Number(answer);
    return left < 0 ? { lockedForMs: -left } : { left };
  }

  async clearTries(key: string): Promise<void> {
    await this.run((redis) => redis.del(KEY_PREFIX + key));
  }

  async save(key: string, value: string, seconds: number): Promise<void> {
    await this.run((redis) =>
      redis.set(KEY_PREFIX + key, value, 'EX', seconds),
    );
  }

  async read(key: string): Promise<string | undefined> {
    return (
      (await this.run((redis) => redis.get(KEY_PREFIX + key))) ?? undefined
    );
  }

  onModuleDestroy(): void {
    this.redis?.disconnect();
  }

  private async run<T>(command: (redis: Redis) => Promise<T>): Promise<T> {
    if (!this.redis) throw memoryOutage(MEMORY_REASONS.SHARE_UNAVAILABLE);
    try {
      return await command(this.redis);
    } catch {
      throw memoryOutage(MEMORY_REASONS.SHARE_UNAVAILABLE);
    }
  }
}
