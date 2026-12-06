import {
  Logger,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { QueueRedisEnv } from '@app/config';
import {
  createQueueRedisConnectionOptions,
  standaloneRedisConnection,
} from '@app/queue';
import Redis from 'ioredis';
import type { MemoryUnlockStore } from '../application/memory-pin-unlock.service';

const KEY_PREFIX = 'memora:experience:memory-unlock:';

export class RedisMemoryUnlockStore
  implements MemoryUnlockStore, OnModuleDestroy
{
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
    const logger = new Logger(RedisMemoryUnlockStore.name);
    this.redis.on('error', (error: Error) =>
      logger.warn(`Memory unlock Redis: ${error.name}`),
    );
  }

  async save(tokenHash: string, binding: string, expiresInSeconds: number) {
    const redis = this.connection();
    try {
      await redis.set(KEY_PREFIX + tokenHash, binding, 'EX', expiresInSeconds);
    } catch (cause: unknown) {
      throw new ServiceUnavailableException('Memory unlock is unavailable', {
        cause,
      });
    }
  }

  async read(tokenHash: string): Promise<string | null> {
    const redis = this.connection();
    try {
      return await redis.get(KEY_PREFIX + tokenHash);
    } catch (cause: unknown) {
      throw new ServiceUnavailableException('Memory unlock is unavailable', {
        cause,
      });
    }
  }

  onModuleDestroy(): void {
    this.redis?.disconnect();
  }

  private connection(): Redis {
    if (!this.redis)
      throw new ServiceUnavailableException('Memory unlock is unavailable');
    return this.redis;
  }
}
