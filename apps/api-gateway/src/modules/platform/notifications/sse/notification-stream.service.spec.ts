import { randomUUID } from 'node:crypto';
import {
  ServiceUnavailableException,
  UnauthorizedException,
  type MessageEvent,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AUTH_METADATA } from '@app/common';
import {
  NOTIFICATION_REALTIME_CHANNEL,
  type NotificationRealtimeMessage,
} from '@app/contracts';
import type { IamGrpcClient } from '../../../iam/clients/iam-grpc.client';
import type { GatewayAuthenticatedPrincipal } from '../../../iam/auth/gateway-principal';
import type { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import { NotificationsController } from '../controllers/notifications.controller';
import {
  NotificationRealtimeSubscriber,
  parseRealtimeMessage,
  type RealtimeRedisConnection,
} from './notification-realtime.subscriber';
import { NotificationStreamController } from './notification-stream.controller';
import {
  NOTIFICATION_STREAM_HEARTBEAT_MS,
  NOTIFICATION_STREAM_REVALIDATE_MS,
  NotificationStreamService,
} from './notification-stream.service';

class FakeRedis implements RealtimeRedisConnection {
  readonly listeners = new Map<string, ((...args: unknown[]) => void)[]>();
  subscribed: string[] = [];
  disconnected = false;
  on(event: string, listener: (...args: never[]) => void) {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }
  subscribe(channel: string) {
    this.subscribed.push(channel);
    return Promise.resolve(1);
  }
  disconnect() {
    this.disconnected = true;
  }
}

const QUEUE_REDIS = {
  host: 'redis',
  port: 6379,
  password: 'x'.repeat(16),
  db: 2,
  prefix: 'memora:bull',
  defaultAttempts: 3,
  defaultBackoffMs: 1000,
};

function principal(
  userId = randomUUID(),
  customerIdentityId?: string,
): GatewayAuthenticatedPrincipal {
  return {
    userId,
    accessCredential: 'token-' + userId,
    emailVerified: true,
    tokenId: randomUUID(),
    ...(customerIdentityId !== undefined && { customerIdentityId }),
  };
}

function message(
  recipient: NotificationRealtimeMessage['recipient'],
  notificationId = randomUUID(),
): NotificationRealtimeMessage {
  return {
    version: 1,
    type: 'notification.created',
    recipient,
    occurredAt: new Date().toISOString(),
    data: {
      notificationId,
      notificationType: 'DELIVERY_REBOOK',
      title: 'MEMORA',
      createdAt: new Date().toISOString(),
    },
  };
}

function setup(options: { redis?: boolean } = {}) {
  const redis = new FakeRedis();
  const config = {
    get: (key: string) =>
      key === 'apiGateway.queueRedis' && options.redis !== false
        ? QUEUE_REDIS
        : undefined,
  } as unknown as ConfigService;
  const subscriber = new NotificationRealtimeSubscriber(config, () => redis);
  subscriber.onModuleInit();
  const countUnread = jest.fn().mockResolvedValue({ unreadCount: 4 });
  const validateAccessToken = jest.fn();
  const service = new NotificationStreamService(
    subscriber,
    { countUnread } as unknown as NotificationGrpcClient,
    { validateAccessToken } as unknown as IamGrpcClient,
  );
  service.onModuleInit();
  return { redis, subscriber, service, countUnread, validateAccessToken };
}

function collect(
  service: NotificationStreamService,
  who: GatewayAuthenticatedPrincipal,
) {
  const events: MessageEvent[] = [];
  let completed = false;
  const subscription = service.open(who).subscribe({
    next: (event) => events.push(event),
    complete: () => {
      completed = true;
    },
  });
  return {
    events,
    subscription,
    types: () => events.map((event) => event.type),
    get completed() {
      return completed;
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('notification SSE (phase 2)', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends unread_count on open and only the signals of the stream owner', async () => {
    const t = setup();
    const alice = principal(randomUUID(), randomUUID());
    const bob = principal();
    const a = collect(t.service, alice);
    const b = collect(t.service, bob);
    await flush();

    expect(t.redis.subscribed).toEqual([NOTIFICATION_REALTIME_CHANNEL]);
    expect(a.events[0]).toEqual({
      type: 'unread_count',
      data: { unreadCount: 4 },
    });
    expect(t.countUnread).toHaveBeenCalledWith({
      actor: {
        userId: alice.userId,
        customerIdentityId: alice.customerIdentityId,
      },
    });

    t.redis.emit(
      'message',
      NOTIFICATION_REALTIME_CHANNEL,
      JSON.stringify(message({ userId: alice.userId })),
    );
    // Customer-identity notification of Alice (order notifications carry only that id).
    t.redis.emit(
      'message',
      NOTIFICATION_REALTIME_CHANNEL,
      JSON.stringify(message({ customerIdentityId: alice.customerIdentityId })),
    );
    // Another channel and a malformed payload are ignored.
    t.redis.emit(
      'message',
      'other',
      JSON.stringify(message({ userId: bob.userId })),
    );
    t.redis.emit('message', NOTIFICATION_REALTIME_CHANNEL, '{"version":1}');

    expect(a.types()).toEqual([
      'unread_count',
      'notification.created',
      'notification.created',
    ]);
    expect(b.types()).toEqual(['unread_count']);
    expect(a.events[1].data).not.toHaveProperty('recipient');
  });

  it('delivers to every stream of a user (tabs) and caps a user at 5 streams, closing the oldest', async () => {
    const t = setup();
    const alice = principal();
    const streams = Array.from({ length: 5 }, () => collect(t.service, alice));
    await flush();
    t.redis.emit(
      'message',
      NOTIFICATION_REALTIME_CHANNEL,
      JSON.stringify({
        ...message({ userId: alice.userId }),
        type: 'notification.read',
        data: {
          notificationId: randomUUID(),
          readAt: new Date().toISOString(),
        },
      }),
    );
    expect(streams.every((s) => s.types().includes('notification.read'))).toBe(
      true,
    );

    const sixth = collect(t.service, alice);
    await flush();
    expect(streams[0].completed).toBe(true);
    expect(streams[0].events.at(-1)).toEqual({
      type: 'close',
      data: { reason: 'STREAM_LIMIT' },
      retry: 3000,
    });
    expect(streams.slice(1).every((s) => !s.completed)).toBe(true);
    expect(sixth.completed).toBe(false);
    expect(t.service.streamIdsOf(alice.userId)).toHaveLength(5);

    sixth.subscription.unsubscribe();
    expect(t.service.streamIdsOf(alice.userId)).toHaveLength(4);
  });

  it('sends resync to every open stream after the Redis subscriber reconnects', async () => {
    const t = setup();
    const a = collect(t.service, principal());
    const b = collect(t.service, principal());
    await flush();
    t.redis.emit('close');
    expect(t.subscriber.isConnected).toBe(false);
    t.redis.emit('ready');
    expect(t.subscriber.isConnected).toBe(true);
    for (const s of [a, b]) {
      expect(s.events.at(-1)).toEqual({
        type: 'resync',
        data: { reason: 'REDIS_RECONNECTED' },
      });
    }
  });

  it('revalidates the token every 5 minutes and closes the stream on a revoked token', async () => {
    jest.useFakeTimers();
    const t = setup();
    const alice = principal();
    const s = collect(t.service, alice);
    await Promise.resolve();

    t.validateAccessToken.mockResolvedValueOnce({ userId: alice.userId });
    await jest.advanceTimersByTimeAsync(NOTIFICATION_STREAM_REVALIDATE_MS);
    expect(t.validateAccessToken).toHaveBeenCalledWith(alice.accessCredential);
    expect(s.completed).toBe(false);
    expect(s.types()).toContain('heartbeat');
    expect(s.types().filter((type) => type === 'heartbeat').length).toBe(
      Math.floor(
        NOTIFICATION_STREAM_REVALIDATE_MS / NOTIFICATION_STREAM_HEARTBEAT_MS,
      ),
    );

    t.validateAccessToken.mockRejectedValueOnce(new UnauthorizedException());
    await jest.advanceTimersByTimeAsync(NOTIFICATION_STREAM_REVALIDATE_MS);
    expect(s.completed).toBe(true);
    expect(s.events.at(-1)).toEqual({
      type: 'close',
      data: { reason: 'TOKEN_INVALID' },
      retry: 3000,
    });
    expect(t.service.size).toBe(0);
  });

  it('keeps a stream through a short IAM outage and closes it after 3 failed checks', async () => {
    const t = setup();
    const alice = principal();
    const s = collect(t.service, alice);
    await flush();
    const [id] = t.service.streamIdsOf(alice.userId);
    t.validateAccessToken.mockRejectedValue(new ServiceUnavailableException());
    await t.service.revalidate(id);
    await t.service.revalidate(id);
    expect(s.completed).toBe(false);
    await t.service.revalidate(id);
    expect(s.completed).toBe(true);
    expect(s.events.at(-1)?.data).toEqual({
      reason: 'REVALIDATION_UNAVAILABLE',
    });
  });

  it('closes every stream with a retry hint on shutdown', async () => {
    const t = setup();
    const a = collect(t.service, principal());
    await flush();
    t.service.beforeApplicationShutdown();
    t.subscriber.onApplicationShutdown();
    expect(a.completed).toBe(true);
    expect(a.events.at(-1)).toEqual({
      type: 'close',
      data: { reason: 'SHUTDOWN' },
      retry: 3000,
    });
    expect(t.redis.disconnected).toBe(true);
  });

  it('boots without QUEUE_REDIS_*: no connection, stream route answers 503', () => {
    const t = setup({ redis: false });
    expect(t.subscriber.configured).toBe(false);
    expect(t.redis.subscribed).toEqual([]);
    const controller = new NotificationStreamController(t.service);
    expect(() => controller.stream(principal())).toThrow(
      ServiceUnavailableException,
    );
  });

  it('parses only well-formed realtime messages', () => {
    const ok = message({ userId: randomUUID() });
    expect(parseRealtimeMessage(JSON.stringify(ok))).toEqual(ok);
    expect(parseRealtimeMessage('not json')).toBeUndefined();
    expect(
      parseRealtimeMessage(JSON.stringify({ ...ok, recipient: {} })),
    ).toBeUndefined();
    expect(
      parseRealtimeMessage(
        JSON.stringify({ ...ok, recipient: { userId: 'x' } }),
      ),
    ).toBeUndefined();
    expect(
      parseRealtimeMessage(JSON.stringify({ ...ok, type: 'other' })),
    ).toBeUndefined();
    expect(
      parseRealtimeMessage(
        JSON.stringify({ ...ok, data: { ...ok.data, notificationId: 1 } }),
      ),
    ).toBeUndefined();
  });

  it('opens the inbox routes to any authenticated user without making them public', () => {
    for (const target of [
      NotificationsController,
      NotificationStreamController,
    ]) {
      const handlers = Object.getOwnPropertyNames(target.prototype)
        .filter((name) => name !== 'constructor')
        .map(
          (name) =>
            (target.prototype as unknown as Record<string, unknown>)[name],
        );
      for (const metadataTarget of [target, ...handlers] as object[]) {
        expect(
          Reflect.getMetadata(AUTH_METADATA.PUBLIC, metadataTarget),
        ).toBeUndefined();
        expect(
          Reflect.getMetadata(AUTH_METADATA.PERMISSIONS, metadataTarget),
        ).toBeUndefined();
        expect(
          Reflect.getMetadata(AUTH_METADATA.ALLOW_GUEST, metadataTarget),
        ).toBeUndefined();
      }
    }
  });

  it('maps cursor and deprecated page listing and keeps the POST read-all alias', async () => {
    const list = jest
      .fn()
      .mockResolvedValueOnce({
        items: [{ notificationId: 'n1' }],
        unreadCount: 2,
        nextCursor: 'abc',
      })
      .mockResolvedValueOnce({ items: [], total: 0 });
    const markAllRead = jest.fn().mockResolvedValue({ markedCount: 1 });
    const controller = new NotificationsController({
      list,
      markAllRead,
    } as unknown as NotificationGrpcClient);
    const alice = principal();

    const cursorPage = await controller.list(alice, {
      limit: 20,
      cursor: 'xyz',
      status: 'unread',
    });
    expect(list).toHaveBeenLastCalledWith({
      actor: { userId: alice.userId },
      page: 0,
      limit: 20,
      unreadOnly: false,
      cursor: 'xyz',
      status: 'unread',
    });
    expect(cursorPage.data).toEqual([{ notificationId: 'n1' }]);
    expect(cursorPage.options.meta).toEqual({
      limit: 20,
      unreadCount: 2,
      nextCursor: 'abc',
    });

    const legacy = await controller.list(alice, {
      limit: 10,
      page: 1,
      unread: true,
    });
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, limit: 10, unreadOnly: true }),
    );
    expect(legacy.options.meta).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      unreadCount: 0,
      nextCursor: null,
    });
    await expect(
      controller.list(alice, { limit: 10, page: 1, cursor: 'xyz' }),
    ).rejects.toThrow('Use either cursor or page, not both');

    await expect(controller.markAllRead(alice)).resolves.toEqual({
      markedCount: 1,
    });
    await expect(controller.markAllReadLegacy(alice)).resolves.toEqual({
      markedCount: 1,
    });
  });
});
