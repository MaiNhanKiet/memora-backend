import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { QueueRedisEnv } from '@app/config';
import Redis from 'ioredis';

/**
 * The Redis that keeps its data (`noeviction`, on disk), shared with the queues: QUEUE_REDIS_*.
 * Never the cache one, which drops keys when it is full. Commerce starts without it.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(config: ConfigService) {
    const { host, port, password, db } =
      config.getOrThrow<QueueRedisEnv>('queueRedis');
    this.client = new Redis({
      host,
      port,
      password,
      db,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    this.client.on('error', (error: Error) =>
      this.logger.debug(`Redis: ${error.message}`),
    );
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
    } catch {
      this.logger.warn('Redis is not reachable; it is tried again');
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }

  /** Answers 503 when Redis does not. */
  async run<T>(command: (client: Redis) => Promise<T>): Promise<T> {
    try {
      return await command(this.client);
    } catch (error: unknown) {
      this.logger.error(
        `A Redis command failed (${error instanceof Error ? error.name : 'unknown'})`,
      );
      throw new ServiceUnavailableException('Redis unavailable');
    }
  }
}
