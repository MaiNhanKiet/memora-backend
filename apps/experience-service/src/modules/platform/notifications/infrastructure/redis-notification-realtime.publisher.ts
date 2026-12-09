import { Logger, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import {
  redisStandaloneConnectionFields,
  type QueueRedisEnv,
} from '@app/config';
import {
  NOTIFICATION_REALTIME_CHANNEL,
  type NotificationRealtimeMessage,
} from '@app/contracts';
import type { NotificationRealtimePublisherPort } from '../application/notification-realtime.port';

const COMMAND_TIMEOUT_MS = 1500;

/**
 * Redis Pub/Sub publisher on the shared queue Redis (QUEUE_REDIS_*). The connection opens on the
 * first publish, so Experience boots without Redis; an outage fails the publish (logged by the
 * caller), never the RPC.
 */
export class RedisNotificationRealtimePublisher
  implements NotificationRealtimePublisherPort, OnModuleDestroy
{
  readonly available = true;
  private readonly logger = new Logger(RedisNotificationRealtimePublisher.name);
  private client: Redis | undefined;

  constructor(private readonly queueRedis: QueueRedisEnv) {}

  async publish(message: NotificationRealtimeMessage): Promise<void> {
    await this.getClient().publish(
      NOTIFICATION_REALTIME_CHANNEL,
      JSON.stringify(message),
    );
  }

  onModuleDestroy(): void {
    this.client?.disconnect();
    this.client = undefined;
  }

  private getClient(): Redis {
    if (this.client === undefined) {
      this.client = new Redis({
        ...redisStandaloneConnectionFields(this.queueRedis),
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        commandTimeout: COMMAND_TIMEOUT_MS,
        connectTimeout: COMMAND_TIMEOUT_MS,
      });
      this.client.on('error', (error: Error) => {
        this.logger.warn(`Notification realtime Redis error: ${error.name}`);
      });
    }
    return this.client;
  }
}

/** QUEUE_REDIS_* not set: signals are dropped; clients still read the inbox through REST. */
export class UnconfiguredNotificationRealtimePublisher implements NotificationRealtimePublisherPort {
  readonly available = false;

  publish(): Promise<void> {
    return Promise.resolve();
  }
}
