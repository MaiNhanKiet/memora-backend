import {
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { Subject, type Observable } from 'rxjs';
import {
  redisStandaloneConnectionFields,
  type QueueRedisEnv,
} from '@app/config';
import {
  NOTIFICATION_REALTIME_CHANNEL,
  NOTIFICATION_REALTIME_EVENT_TYPES,
  type NotificationRealtimeMessage,
} from '@app/contracts';

const MAX_RECONNECT_DELAY_MS = 15_000;
const MAX_MESSAGE_BYTES = 8_192;
const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Minimal Redis surface used here (ioredis in production, a fake in tests). */
export interface RealtimeRedisConnection {
  on(
    event: 'message',
    listener: (channel: string, message: string) => void,
  ): unknown;
  on(event: 'ready' | 'close', listener: () => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  subscribe(channel: string): Promise<unknown>;
  disconnect(): void;
}

export type RealtimeRedisFactory = (
  queueRedis: QueueRedisEnv,
) => RealtimeRedisConnection;

/** Optional provider replacing the ioredis connection (tests). */
export const REALTIME_REDIS_FACTORY = Symbol('REALTIME_REDIS_FACTORY');

/**
 * Dedicated Redis Pub/Sub subscriber of this Gateway instance on the queue Redis (QUEUE_REDIS_*,
 * same variables as the platform audit producer). Optional: without QUEUE_REDIS_HOST the Gateway
 * boots and serves every route; only GET /notifications/stream answers 503. The connection is
 * opened in the background and retried forever, so a Redis outage never blocks boot.
 * Every (re)connection emits `ready$`, so open streams get `resync`.
 */
@Injectable()
export class NotificationRealtimeSubscriber
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(NotificationRealtimeSubscriber.name);
  private readonly messages = new Subject<NotificationRealtimeMessage>();
  private readonly readySignals = new Subject<void>();
  private readonly factory: RealtimeRedisFactory;
  private connection: RealtimeRedisConnection | undefined;
  private connected = false;

  constructor(
    private readonly config: ConfigService,
    @Optional()
    @Inject(REALTIME_REDIS_FACTORY)
    factory?: RealtimeRedisFactory,
  ) {
    this.factory = factory ?? createRealtimeRedis;
  }

  /** True when QUEUE_REDIS_* is configured (the stream route is offered). */
  get configured(): boolean {
    return this.connection !== undefined;
  }

  /** True while the subscriber connection is up. */
  get isConnected(): boolean {
    return this.connected;
  }

  get messages$(): Observable<NotificationRealtimeMessage> {
    return this.messages.asObservable();
  }

  /** Emits on every (re)connection: streams answer with `resync`. */
  get ready$(): Observable<void> {
    return this.readySignals.asObservable();
  }

  onModuleInit(): void {
    const queueRedis = this.config.get<QueueRedisEnv>('apiGateway.queueRedis');
    if (queueRedis === undefined) {
      this.logger.warn(
        'QUEUE_REDIS_* is not set: GET /notifications/stream is unavailable',
      );
      return;
    }
    const connection = this.factory(queueRedis);
    this.connection = connection;
    connection.on('message', (channel, message) => {
      this.handleMessage(channel, message);
    });
    connection.on('ready', () => {
      this.handleReady();
    });
    connection.on('close', () => {
      this.connected = false;
    });
    connection.on('error', (error) => {
      this.logger.warn(`Notification realtime Redis error: ${error.name}`);
    });
    // ioredis re-subscribes after every reconnection (autoResubscribe).
    connection.subscribe(NOTIFICATION_REALTIME_CHANNEL).catch((error) => {
      this.logger.warn(
        `Notification realtime subscribe failed: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
    });
  }

  onApplicationShutdown(): void {
    this.connection?.disconnect();
    this.connected = false;
    this.messages.complete();
    this.readySignals.complete();
  }

  /** Public for tests. Malformed or foreign messages are dropped. */
  handleMessage(channel: string, raw: string): void {
    if (channel !== NOTIFICATION_REALTIME_CHANNEL) {
      return;
    }
    const message = parseRealtimeMessage(raw);
    if (message === undefined) {
      this.logger.warn('Dropped a malformed notification realtime message');
      return;
    }
    this.messages.next(message);
  }

  /** Public for tests. */
  handleReady(): void {
    this.connected = true;
    this.readySignals.next();
  }
}

function createRealtimeRedis(
  queueRedis: QueueRedisEnv,
): RealtimeRedisConnection {
  return new Redis({
    ...redisStandaloneConnectionFields(queueRedis),
    connectionName: 'memora-gateway-notifications',
    maxRetriesPerRequest: null,
    retryStrategy: (times: number) =>
      Math.min(times * 1_000, MAX_RECONNECT_DELAY_MS),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max = 300): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

/** Strict shape check of NotificationRealtimeMessage; undefined when anything is off. */
export function parseRealtimeMessage(
  raw: string,
): NotificationRealtimeMessage | undefined {
  if (raw.length > MAX_MESSAGE_BYTES) {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !isText(value.occurredAt, 40) ||
    !isRecord(value.recipient) ||
    !isRecord(value.data)
  ) {
    return undefined;
  }
  const { userId, customerIdentityId } = value.recipient;
  if (
    (userId !== undefined && !isId(userId)) ||
    (customerIdentityId !== undefined && !isId(customerIdentityId)) ||
    (userId === undefined && customerIdentityId === undefined)
  ) {
    return undefined;
  }
  const recipient = {
    ...(userId !== undefined && { userId }),
    ...(customerIdentityId !== undefined && { customerIdentityId }),
  };
  const base = { version: 1 as const, recipient, occurredAt: value.occurredAt };
  const data = value.data;
  const type = value.type;
  if (
    typeof type !== 'string' ||
    !(NOTIFICATION_REALTIME_EVENT_TYPES as readonly string[]).includes(type)
  ) {
    return undefined;
  }
  switch (type) {
    case 'notification.created':
      return isId(data.notificationId) &&
        isText(data.notificationType, 60) &&
        isText(data.title, 200) &&
        isText(data.createdAt, 40)
        ? {
            ...base,
            type,
            data: {
              notificationId: data.notificationId,
              notificationType: data.notificationType,
              title: data.title,
              createdAt: data.createdAt,
            },
          }
        : undefined;
    case 'notification.read':
      return isId(data.notificationId) && isText(data.readAt, 40)
        ? {
            ...base,
            type,
            data: { notificationId: data.notificationId, readAt: data.readAt },
          }
        : undefined;
    case 'notification.unread':
    case 'notification.deleted':
      return isId(data.notificationId)
        ? { ...base, type, data: { notificationId: data.notificationId } }
        : undefined;
    case 'notification.read_all':
      return isText(data.readAt, 40) &&
        typeof data.markedCount === 'number' &&
        Number.isInteger(data.markedCount) &&
        data.markedCount >= 0
        ? {
            ...base,
            type,
            data: { readAt: data.readAt, markedCount: data.markedCount },
          }
        : undefined;
    default:
      return undefined;
  }
}
