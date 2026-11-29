import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import {
  redisStandaloneConnectionFields,
  validateQueueRedisEnv,
} from '@app/config';
import { CounterStore } from './consultation-rate-limiter';

const COMMAND_TIMEOUT_MS = 1500;

/**
 * Counters on the shared queue Redis (`QUEUE_REDIS_*`). The connection opens on
 * first use, so Experience boots without Redis; a missing or invalid setting
 * surfaces as an error on the first counted message.
 */
@Injectable()
export class RedisCounterStore extends CounterStore implements OnModuleDestroy {
  private readonly logger = new Logger(RedisCounterStore.name);
  private client: Redis | undefined;

  async increment(key: string, ttlSeconds: number): Promise<number> {
    const redis = this.getClient();
    const count = await redis.incr(key);
    if (count === 1 || (await redis.ttl(key)) < 0) {
      await redis.expire(key, ttlSeconds);
    }
    return count;
  }

  onModuleDestroy(): void {
    if (this.client !== undefined) {
      this.client.disconnect();
      this.client = undefined;
    }
  }

  private getClient(): Redis {
    if (this.client === undefined) {
      const env = validateQueueRedisEnv(process.env);
      this.client = new Redis({
        ...redisStandaloneConnectionFields(env),
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        commandTimeout: COMMAND_TIMEOUT_MS,
        connectTimeout: COMMAND_TIMEOUT_MS,
      });
      this.client.on('error', (error: Error) => {
        this.logger.warn(`Consultation Redis error: ${error.name}`);
      });
    }
    return this.client;
  }
}
