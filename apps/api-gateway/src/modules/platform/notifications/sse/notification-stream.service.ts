import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type MessageEvent,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Observable, type Subscriber, type Subscription } from 'rxjs';
import type { NotificationRealtimeMessage } from '@app/contracts';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { IamGrpcClient } from '../../../iam/clients/iam-grpc.client';
import type { GatewayAuthenticatedPrincipal } from '../../../iam/auth/gateway-principal';
import { NotificationGrpcClient } from '../../clients/notification-grpc.client';
import { NotificationRealtimeSubscriber } from './notification-realtime.subscriber';

export const NOTIFICATION_STREAM_HEARTBEAT_MS = 25_000;
export const NOTIFICATION_STREAM_REVALIDATE_MS = 5 * 60_000;
export const NOTIFICATION_STREAM_MAX_PER_USER = 5;
/** Consecutive IAM outages tolerated before a stream is closed. */
export const NOTIFICATION_STREAM_MAX_REVALIDATION_FAILURES = 3;
/** Reconnect hint sent with the final `close` event. */
export const NOTIFICATION_STREAM_RETRY_MS = 3_000;

export type NotificationStreamCloseReason =
  'TOKEN_INVALID' | 'REVALIDATION_UNAVAILABLE' | 'STREAM_LIMIT' | 'SHUTDOWN';

interface StreamConnection {
  readonly id: number;
  readonly userId: string;
  readonly customerIdentityId: string | undefined;
  readonly accessCredential: string;
  readonly principal: GatewayAuthenticatedPrincipal;
  readonly sink: Subscriber<MessageEvent>;
  readonly timers: NodeJS.Timeout[];
  revalidating: boolean;
  revalidationFailures: number;
  closed: boolean;
}

/**
 * Per-instance registry of open inbox streams (GET /notifications/stream). Each stream gets only
 * the realtime signals addressed to its verified principal (user id, or its customer identity),
 * plus `unread_count` on open, `heartbeat` every 25 s and `resync` after every Redis
 * (re)connection. At most 5 streams per user: the oldest is closed. The access token is checked
 * with IAM every 5 minutes; an invalid, expired or revoked token closes the stream.
 */
@Injectable()
export class NotificationStreamService
  implements OnModuleInit, OnModuleDestroy, BeforeApplicationShutdown
{
  private readonly logger = new Logger(NotificationStreamService.name);
  private readonly connections = new Map<number, StreamConnection>();
  private readonly byUser = new Map<string, Set<StreamConnection>>();
  private readonly byCustomerIdentity = new Map<
    string,
    Set<StreamConnection>
  >();
  private readonly subscriptions: Subscription[] = [];
  private nextId = 1;

  constructor(
    private readonly realtime: NotificationRealtimeSubscriber,
    private readonly notifications: NotificationGrpcClient,
    private readonly iam: IamGrpcClient,
  ) {}

  /** False when QUEUE_REDIS_* is not configured: the stream route answers 503. */
  get available(): boolean {
    return this.realtime.configured;
  }

  /** Open streams (all users) on this instance. */
  get size(): number {
    return this.connections.size;
  }

  onModuleInit(): void {
    this.subscriptions.push(
      this.realtime.messages$.subscribe((message) => {
        this.dispatch(message);
      }),
      this.realtime.ready$.subscribe(() => {
        this.broadcast({
          type: 'resync',
          data: { reason: 'REDIS_RECONNECTED' },
        });
      }),
    );
  }

  /** Graceful shutdown: every stream gets `close` with a retry hint, then ends. */
  beforeApplicationShutdown(): void {
    for (const connection of [...this.connections.values()]) {
      this.close(connection, 'SHUTDOWN');
    }
  }

  onModuleDestroy(): void {
    this.beforeApplicationShutdown();
    for (const subscription of this.subscriptions.splice(0)) {
      subscription.unsubscribe();
    }
  }

  open(principal: GatewayAuthenticatedPrincipal): Observable<MessageEvent> {
    return new Observable<MessageEvent>((sink) => {
      const connection = this.register(principal, sink);
      this.enforceLimit(principal.userId);
      void this.sendUnreadCount(connection);
      return () => {
        this.unregister(connection);
      };
    });
  }

  /** Public for tests: runs one IAM check of the stream's access token. */
  async revalidate(connectionId: number): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (connection === undefined || connection.revalidating) {
      return;
    }
    connection.revalidating = true;
    try {
      const principal = await this.iam.validateAccessToken(
        connection.accessCredential,
      );
      if (principal.userId !== connection.userId) {
        this.close(connection, 'TOKEN_INVALID');
        return;
      }
      connection.revalidationFailures = 0;
    } catch (error) {
      if (isAuthFailure(error)) {
        this.close(connection, 'TOKEN_INVALID');
        return;
      }
      connection.revalidationFailures += 1;
      this.logger.warn(
        `Stream token check unavailable (${connection.revalidationFailures}): ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
      if (
        connection.revalidationFailures >=
        NOTIFICATION_STREAM_MAX_REVALIDATION_FAILURES
      ) {
        this.close(connection, 'REVALIDATION_UNAVAILABLE');
      }
    } finally {
      connection.revalidating = false;
    }
  }

  /** Ids of the open streams of a user, oldest first (tests and diagnostics). */
  streamIdsOf(userId: string): number[] {
    return [...(this.byUser.get(userId) ?? [])].map(({ id }) => id);
  }

  private register(
    principal: GatewayAuthenticatedPrincipal,
    sink: Subscriber<MessageEvent>,
  ): StreamConnection {
    const connection: StreamConnection = {
      id: this.nextId++,
      userId: principal.userId,
      customerIdentityId: principal.customerIdentityId,
      accessCredential: principal.accessCredential,
      principal,
      sink,
      timers: [],
      revalidating: false,
      revalidationFailures: 0,
      closed: false,
    };
    this.connections.set(connection.id, connection);
    addTo(this.byUser, connection.userId, connection);
    if (connection.customerIdentityId !== undefined) {
      addTo(this.byCustomerIdentity, connection.customerIdentityId, connection);
    }
    const heartbeat = setInterval(() => {
      this.send(connection, {
        type: 'heartbeat',
        data: { timestamp: new Date().toISOString() },
      });
    }, NOTIFICATION_STREAM_HEARTBEAT_MS);
    const revalidation = setInterval(() => {
      void this.revalidate(connection.id);
    }, NOTIFICATION_STREAM_REVALIDATE_MS);
    heartbeat.unref();
    revalidation.unref();
    connection.timers.push(heartbeat, revalidation);
    return connection;
  }

  private unregister(connection: StreamConnection): void {
    connection.closed = true;
    for (const timer of connection.timers.splice(0)) {
      clearInterval(timer);
    }
    this.connections.delete(connection.id);
    removeFrom(this.byUser, connection.userId, connection);
    if (connection.customerIdentityId !== undefined) {
      removeFrom(
        this.byCustomerIdentity,
        connection.customerIdentityId,
        connection,
      );
    }
  }

  private enforceLimit(userId: string): void {
    const open = [...(this.byUser.get(userId) ?? [])];
    const excess = open.length - NOTIFICATION_STREAM_MAX_PER_USER;
    for (const connection of open.slice(0, Math.max(0, excess))) {
      this.close(connection, 'STREAM_LIMIT');
    }
  }

  private async sendUnreadCount(connection: StreamConnection): Promise<void> {
    try {
      const { unreadCount } = await this.notifications.countUnread({
        actor: toVerifiedActor(connection.principal),
      });
      this.send(connection, {
        type: 'unread_count',
        data: { unreadCount: unreadCount ?? 0 },
      });
    } catch (error) {
      this.logger.warn(
        `Initial unread count failed: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
      this.send(connection, {
        type: 'resync',
        data: { reason: 'UNREAD_COUNT_UNAVAILABLE' },
      });
    }
  }

  private dispatch(message: NotificationRealtimeMessage): void {
    const targets = new Set<StreamConnection>();
    const { userId, customerIdentityId } = message.recipient;
    if (userId !== undefined) {
      for (const connection of this.byUser.get(userId) ?? []) {
        targets.add(connection);
      }
    }
    if (customerIdentityId !== undefined) {
      for (const connection of this.byCustomerIdentity.get(
        customerIdentityId,
      ) ?? []) {
        targets.add(connection);
      }
    }
    for (const connection of targets) {
      this.send(connection, { type: message.type, data: message.data });
    }
  }

  private broadcast(event: MessageEvent): void {
    for (const connection of this.connections.values()) {
      this.send(connection, event);
    }
  }

  private send(connection: StreamConnection, event: MessageEvent): void {
    if (!connection.closed) {
      connection.sink.next(event);
    }
  }

  private close(
    connection: StreamConnection,
    reason: NotificationStreamCloseReason,
  ): void {
    if (connection.closed) {
      return;
    }
    this.send(connection, {
      type: 'close',
      data: { reason },
      retry: NOTIFICATION_STREAM_RETRY_MS,
    });
    this.unregister(connection);
    connection.sink.complete();
  }
}

const AUTH_FAILURE_STATUSES: ReadonlySet<number> = new Set<number>([
  HttpStatus.UNAUTHORIZED,
  HttpStatus.FORBIDDEN,
]);

function isAuthFailure(error: unknown): boolean {
  if (!(error instanceof HttpException)) {
    return false;
  }
  const status: number = error.getStatus();
  return AUTH_FAILURE_STATUSES.has(status);
}

function addTo(
  index: Map<string, Set<StreamConnection>>,
  key: string,
  connection: StreamConnection,
): void {
  const set = index.get(key) ?? new Set<StreamConnection>();
  set.add(connection);
  index.set(key, set);
}

function removeFrom(
  index: Map<string, Set<StreamConnection>>,
  key: string,
  connection: StreamConnection,
): void {
  const set = index.get(key);
  if (set === undefined) {
    return;
  }
  set.delete(connection);
  if (set.size === 0) {
    index.delete(key);
  }
}
