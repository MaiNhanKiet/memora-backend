import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { QueueRedisEnv } from '@app/config';
import {
  createQueueRedisConnectionOptions,
  standaloneRedisConnection,
} from '@app/queue';

const COMMAND_TIMEOUT_MS = 1500;

/**
 * The connection of the chat to the queue Redis (`QUEUE_REDIS_*`). Without that setting, and
 * while Redis is away, every command fails and the callers decide what that means.
 */
@Injectable()
export class ConsultationRedis implements OnModuleDestroy {
  private readonly redis?: Redis;

  constructor(config: ConfigService) {
    const options = config.get<QueueRedisEnv>('experience.knowledgeQueue');
    if (!options) return;
    this.redis = new Redis({
      ...standaloneRedisConnection(
        createQueueRedisConnectionOptions({ ...options, role: 'producer' }),
      ),
      enableOfflineQueue: true,
      connectTimeout: COMMAND_TIMEOUT_MS,
      commandTimeout: COMMAND_TIMEOUT_MS,
    });
    const logger = new Logger(ConsultationRedis.name);
    this.redis.on('error', (error: Error) =>
      logger.warn(`Consultation Redis: ${error.name}`),
    );
  }

  get client(): Redis {
    if (!this.redis) throw new Error('QUEUE_REDIS_* is not set');
    return this.redis;
  }

  onModuleDestroy(): void {
    this.redis?.disconnect();
  }
}
