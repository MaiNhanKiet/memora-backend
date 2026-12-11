import { randomUUID } from 'node:crypto';
import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { validateExperienceEnv } from '@app/config';
import type {
  EnqueueNotificationRequest,
  NotificationRealtimeMessage,
  NotificationType,
} from '@app/contracts';
import { Prisma } from '../../../../generated/prisma/client';
import type { PrismaService } from '../../../persistence/prisma/prisma.service';
import { DispatchNotificationOutboxUseCase } from './application/dispatch-notification-outbox.use-case';
import { EnqueueNotificationUseCase } from './application/enqueue-notification.use-case';
import {
  InAppNotificationsUseCases,
  type InboxActor,
} from './application/in-app-notifications.use-cases';
import {
  OUTBOX_BATCH_SIZE,
  OUTBOX_LEASE_MS,
  OUTBOX_MAX_ATTEMPTS,
} from './application/notification.constants';
import {
  NotificationOutboxWakeup,
  outboxBackoffMs,
  type ClaimedOutboxRow,
  type NotificationOutboxKind,
} from './application/notification-outbox';
import {
  PushSendError,
  type PushMessage,
  type PushSenderPort,
} from './application/notification-push.port';
import type { NotificationQueuePort } from './application/notification-queue.port';
import type { NotificationRealtimePublisherPort } from './application/notification-realtime.port';
import { clampRetentionDays } from './application/notification-retention.port';
import { ProcessNotificationDeliveryUseCase } from './application/process-notification-delivery.use-case';
import { ProcessPushDeliveryUseCase } from './application/process-push-delivery.use-case';
import { PurgeExpiredNotificationsUseCase } from './application/purge-expired-notifications.use-case';
import { PushDevicesUseCases } from './application/push-devices.use-cases';
import { SweepPendingNotificationsUseCase } from './application/sweep-pending-notifications.use-case';
import { isEmailDelivered } from './domain/notification-inbox-policy';
import { renderNotification } from './domain/notification-templates';
import {
  classifyFirebaseMessagingError,
  DisabledPushSender,
  resolvePushSettings,
} from './infrastructure/firebase-push.sender';
import { PrismaNotificationOutboxRepository } from './infrastructure/prisma-notification-outbox.repository';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository';
import { PrismaPushDeviceRepository } from './infrastructure/prisma-push-device.repository';

// ---------------------------------------------------------------------------
// In-memory stand-in for the Prisma calls the repositories make. It evaluates the real `where`
// objects the repositories build (AND/OR, equality, null, not, lt/lte/gte, in, relation none), so
// the owner scoping, cursor, retention and outbox conditions are exercised as written. An
// interactive $transaction restores every table when its callback throws (rollback).
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date)
    return a.getTime() === b.getTime();
  return a === b;
}

function compare(a: unknown, b: unknown): number {
  const left = a instanceof Date ? a.getTime() : (a as string | number);
  const right = b instanceof Date ? b.getTime() : (b as string | number);
  return left < right ? -1 : left > right ? 1 : 0;
}

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

type Table = 'notifications' | 'deliveries' | 'devices' | 'outbox';

const UNIQUE_KEYS: Record<Table, string[]> = {
  notifications: ['id', 'event_id', 'dedupe_key'],
  deliveries: ['id'],
  devices: ['id', 'installation_id', 'fcm_token'],
  outbox: ['id'],
};

function defaults(table: Table): Row {
  const now = new Date();
  switch (table) {
    case 'notifications':
      return {
        id: randomUUID(),
        read_at: null,
        deleted_at: null,
        recipient_user_id: null,
        recipient_customer_identity_id: null,
        recipient_email: null,
        reference_type: null,
        reference_id: null,
        inbox_visible: false,
        data_json: {},
        created_at: now,
      };
    case 'deliveries':
      return {
        id: randomUUID(),
        push_device_id: null,
        status: 'PENDING',
        attempt_count: 0,
        last_error: null,
        provider_message_id: null,
        sent_at: null,
        scheduled_at: null,
        created_at: now,
        updated_at: now,
      };
    case 'devices':
      return {
        id: randomUUID(),
        customer_identity_id: null,
        app_version: null,
        active: true,
        last_seen_at: now,
        created_at: now,
        updated_at: now,
      };
    case 'outbox':
      return {
        id: randomUUID(),
        notification_id: null,
        payload_json: {},
        status: 'PENDING',
        attempts: 0,
        available_at: now,
        locked_by: null,
        locked_until: null,
        last_error: null,
        processed_at: null,
        created_at: now,
      };
  }
}

class FakeDb {
  notifications: Row[] = [];
  deliveries: Row[] = [];
  devices: Row[] = [];
  outbox: Row[] = [];
  /** Makes the next outbox write throw (rollback test). */
  failNextOutboxWrite = false;

  rows(table: Table): Row[] {
    return this[table];
  }

  relation(row: Row, name: string): Row[] {
    return name === 'notification_deliveries'
      ? this.deliveries.filter((d) => d.notification_id === row.id)
      : [];
  }

  matches(row: Row, where: Where | undefined): boolean {
    if (!where) return true;
    return Object.entries(where).every(([key, cond]) => {
      if (key === 'AND')
        return (Array.isArray(cond) ? cond : [cond]).every((w: Where) =>
          this.matches(row, w),
        );
      if (key === 'OR')
        return (cond as Where[]).some((w) => this.matches(row, w));
      if (key === 'notification_deliveries') {
        const none = (cond as { none: Where }).none;
        return !this.relation(row, key).some((d) => this.matches(d, none));
      }
      const value = row[key];
      if (cond === null) return value === null || value === undefined;
      if (
        typeof cond === 'object' &&
        !(cond instanceof Date) &&
        cond !== null
      ) {
        const ops = cond as Record<string, unknown>;
        return Object.entries(ops).every(([op, operand]) => {
          if (op === 'not')
            return operand === null
              ? value !== null && value !== undefined
              : !sameValue(value, operand);
          if (op === 'lt') return value !== null && compare(value, operand) < 0;
          if (op === 'lte')
            return value !== null && compare(value, operand) <= 0;
          if (op === 'gte')
            return value !== null && compare(value, operand) >= 0;
          if (op === 'in') return (operand as unknown[]).includes(value);
          throw new Error(`unsupported operator ${op}`);
        });
      }
      return sameValue(value, cond);
    });
  }

  sort(rows: Row[], orderBy: unknown): Row[] {
    const orders = (Array.isArray(orderBy) ? orderBy : [orderBy]).filter(
      Boolean,
    ) as Record<string, 'asc' | 'desc'>[];
    return [...rows].sort((a, b) => {
      for (const order of orders) {
        const [field, direction] = Object.entries(order)[0];
        const result = compare(a[field], b[field]);
        if (result !== 0) return direction === 'desc' ? -result : result;
      }
      return 0;
    });
  }

  withIncludes(row: Row, include: Record<string, unknown> | undefined): Row {
    if (!include) return { ...row };
    const out: Row = { ...row };
    if (include.notification_deliveries) {
      const spec = include.notification_deliveries as {
        where?: Where;
        take?: number;
      };
      out.notification_deliveries = this.relation(
        row,
        'notification_deliveries',
      )
        .filter((d) => this.matches(d, spec.where))
        .slice(0, spec.take ?? undefined)
        .map((d) => ({ ...d }));
    }
    if (include.notifications) {
      out.notifications = {
        ...this.notifications.find((n) => n.id === row.notification_id),
      };
    }
    if (include.push_devices) {
      const device = this.devices.find((d) => d.id === row.push_device_id);
      out.push_devices = device === undefined ? null : { ...device };
    }
    return out;
  }

  checkUnique(table: Table, row: Row, except?: Row): void {
    for (const key of UNIQUE_KEYS[table]) {
      if (
        row[key] !== null &&
        row[key] !== undefined &&
        this.rows(table).some((r) => r !== except && r[key] === row[key])
      )
        throw uniqueViolation();
    }
  }

  insert(table: Table, data: Row): Row {
    if (table === 'outbox' && this.failNextOutboxWrite) {
      this.failNextOutboxWrite = false;
      throw new Error('outbox write failed');
    }
    const { notification_deliveries: nested, ...fields } = data as Row & {
      notification_deliveries?: { create: Row };
    };
    const row: Row = { ...defaults(table), ...fields };
    this.checkUnique(table, row);
    this.rows(table).push(row);
    if (nested)
      this.insert('deliveries', { ...nested.create, notification_id: row.id });
    return row;
  }

  update(row: Row, data: Row): void {
    for (const [key, value] of Object.entries(data)) {
      if (
        typeof value === 'object' &&
        value !== null &&
        'increment' in (value as Row)
      )
        row[key] =
          (row[key] as number) + (value as { increment: number }).increment;
      else row[key] = value;
    }
  }

  model(table: Table) {
    const find = (
      args: {
        where?: Where;
        orderBy?: unknown;
        skip?: number;
        take?: number;
        include?: Record<string, unknown>;
      } = {},
    ) =>
      this.sort(
        this.rows(table).filter((r) => this.matches(r, args.where)),
        args.orderBy,
      )
        .slice(args.skip ?? 0)
        .slice(0, args.take ?? undefined)
        .map((r) => this.withIncludes(r, args.include));
    const attempt = <T>(work: () => T): Promise<T> => {
      try {
        return Promise.resolve(work());
      } catch (error) {
        return Promise.reject(error as Error);
      }
    };
    return {
      findMany: (args?: Parameters<typeof find>[0]) =>
        Promise.resolve(find(args)),
      findFirst: (args?: Parameters<typeof find>[0]) =>
        Promise.resolve(find(args)[0] ?? null),
      findUnique: (args: Parameters<typeof find>[0]) =>
        Promise.resolve(find(args)[0] ?? null),
      findUniqueOrThrow: (args: Parameters<typeof find>[0]) => {
        const row = find(args)[0];
        return row
          ? Promise.resolve(row)
          : Promise.reject(new Error('not found'));
      },
      count: (args?: { where?: Where }) =>
        Promise.resolve(
          this.rows(table).filter((r) => this.matches(r, args?.where)).length,
        ),
      create: (args: { data: Row; include?: Record<string, unknown> }) =>
        attempt(() =>
          this.withIncludes(this.insert(table, args.data), args.include),
        ),
      createMany: (args: { data: Row | Row[]; skipDuplicates?: boolean }) =>
        attempt(() => {
          const rows = Array.isArray(args.data) ? args.data : [args.data];
          let count = 0;
          for (const data of rows) {
            if (args.skipDuplicates) {
              try {
                this.checkUnique(table, { ...defaults(table), ...data });
              } catch {
                continue;
              }
            }
            this.insert(table, data);
            count += 1;
          }
          return { count };
        }),
      update: (args: { where: Where; data: Row }) =>
        attempt(() => {
          const row = this.rows(table).find((r) => this.matches(r, args.where));
          if (!row) throw new Error('not found');
          this.checkUnique(table, { ...row, ...args.data }, row);
          this.update(row, args.data);
          return { ...row };
        }),
      upsert: (args: { where: Where; create: Row; update: Row }) =>
        attempt(() => {
          const row = this.rows(table).find((r) => this.matches(r, args.where));
          if (!row) return { ...this.insert(table, args.create) };
          this.checkUnique(table, { ...row, ...args.update }, row);
          this.update(row, args.update);
          return { ...row };
        }),
      updateMany: (args: { where: Where; data: Row }) => {
        const rows = this.rows(table).filter((r) =>
          this.matches(r, args.where),
        );
        rows.forEach((r) => this.update(r, args.data));
        return Promise.resolve({ count: rows.length });
      },
      deleteMany: (args: { where: Where }) => {
        const doomed = this.rows(table).filter((r) =>
          this.matches(r, args.where),
        );
        const ids = new Set(doomed.map((r) => r.id));
        this[table] = this.rows(table).filter((r) => !ids.has(r.id));
        if (table === 'notifications') {
          // ON DELETE CASCADE of deliveries and outbox rows.
          this.deliveries = this.deliveries.filter(
            (d) => !ids.has(d.notification_id),
          );
          this.outbox = this.outbox.filter((o) => !ids.has(o.notification_id));
        }
        return Promise.resolve({ count: doomed.length });
      },
    };
  }

  client(): PrismaService {
    const client = {
      notifications: this.model('notifications'),
      notification_deliveries: this.model('deliveries'),
      push_devices: this.model('devices'),
      notification_outbox: this.model('outbox'),
      $transaction: async (arg: unknown) => {
        if (typeof arg !== 'function')
          return Promise.all(arg as Promise<unknown>[]);
        const snapshot = (
          ['notifications', 'deliveries', 'devices', 'outbox'] as const
        ).map(
          (table) => [table, this.rows(table).map((r) => ({ ...r }))] as const,
        );
        try {
          return await (arg as (tx: unknown) => Promise<unknown>)(client);
        } catch (error) {
          for (const [table, rows] of snapshot) this[table] = rows;
          throw error;
        }
      },
    };
    return client as unknown as PrismaService;
  }
}

/** Test clock of the outbox claim: real time plus an offset the test moves forward. */
class Clock {
  offsetMs = 0;
  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }
  advance(ms: number): void {
    this.offsetMs += ms;
  }
}

/**
 * The Prisma outbox repository with its one raw-SQL statement (the claim) replaced by the same
 * rule in memory: due PENDING rows whose lease is free, oldest first, locked for the caller. The
 * JavaScript claim is atomic, like FOR UPDATE SKIP LOCKED. Settle, purge and summary run as
 * written.
 */
class InMemoryClaimOutboxRepository extends PrismaNotificationOutboxRepository {
  constructor(
    private readonly db: FakeDb,
    private readonly clock: Clock,
  ) {
    super(db.client());
  }

  override claim(input: {
    workerId: string;
    leaseMs: number;
    limit: number;
    kinds: readonly NotificationOutboxKind[];
  }): Promise<readonly ClaimedOutboxRow[]> {
    const now = this.clock.now().getTime();
    const free = (row: Row) =>
      row.locked_until === null || (row.locked_until as Date).getTime() < now;
    const due = this.db.outbox
      .map((row, index) => ({ row, index }))
      .filter(
        ({ row }) =>
          row.status === 'PENDING' &&
          (row.available_at as Date).getTime() <= now &&
          free(row) &&
          input.kinds.includes(row.kind as NotificationOutboxKind),
      )
      .sort(
        (a, b) =>
          compare(a.row.available_at, b.row.available_at) || a.index - b.index,
      )
      .slice(0, input.limit);
    for (const { row } of due) {
      row.locked_by = input.workerId;
      row.locked_until = new Date(now + input.leaseMs);
    }
    return Promise.resolve(
      due.map(({ row }) => ({
        id: row.id as string,
        kind: row.kind as string,
        notificationId: row.notification_id as string | null,
        payload: row.payload_json,
        attempts: row.attempts as number,
      })),
    );
  }
}

// ---------------------------------------------------------------------------

const ANY_STRING: unknown = expect.any(String);
const ANY_NUMBER: unknown = expect.any(Number);
const ANY_DATE: unknown = expect.any(Date);
const containing = (text: string): unknown => expect.stringContaining(text);

const ALICE: InboxActor = {
  userId: randomUUID(),
  customerIdentityId: randomUUID(),
};
const BOB: InboxActor = { userId: randomUUID(), customerIdentityId: undefined };

type Job = { deliveryId: string; delayMs: number };

function recordingQueue(jobs: Job[], available = true): NotificationQueuePort {
  return {
    available,
    enqueue: jest.fn((job: Job) => {
      if (!available)
        return Promise.reject(
          new Error('Notification queue is not configured'),
        );
      jobs.push(job);
      return Promise.resolve();
    }),
  };
}

function setup(options: { pushEnabled?: boolean; redis?: boolean } = {}) {
  const redis = options.redis ?? true;
  const db = new FakeDb();
  const repository = new PrismaNotificationRepository(db.client());
  const config: { webBaseUrl: string; pushEnabled: boolean } = {
    webBaseUrl: 'https://memora.test',
    pushEnabled: options.pushEnabled ?? false,
  };
  const published: NotificationRealtimeMessage[] = [];
  const publisher = {
    available: redis,
    publish: jest.fn((message: NotificationRealtimeMessage) => {
      published.push(message);
      return Promise.resolve();
    }),
  } satisfies NotificationRealtimePublisherPort;
  const queued: Job[] = [];
  const queue = recordingQueue(queued, redis);
  const pushQueued: Job[] = [];
  const pushQueue = recordingQueue(pushQueued, redis);
  const wakeup = new NotificationOutboxWakeup();
  const enqueue = new EnqueueNotificationUseCase(repository, config, wakeup);
  const inbox = new InAppNotificationsUseCases(repository, config, wakeup);
  const sent: {
    to: string;
    subject: string;
    text: string;
    idempotencyKey: string;
  }[] = [];
  const sender = {
    configured: true,
    send: jest.fn((email: (typeof sent)[number]) => {
      sent.push(email);
      return Promise.resolve();
    }),
  };
  const deliver = new ProcessNotificationDeliveryUseCase(repository, sender);
  const clock = new Clock();
  const outbox = new InMemoryClaimOutboxRepository(db, clock);
  const newDispatcher = () =>
    new DispatchNotificationOutboxUseCase(
      outbox,
      repository,
      publisher,
      queue,
      pushQueue,
      config,
    );
  const dispatcher = newDispatcher();
  /** Runs the dispatcher until no row is due (what the scheduler loop does). */
  const dispatch = async () => {
    for (let run = 0; run < 50; run++) {
      if ((await dispatcher.runOnce()) === 0) return;
    }
    throw new Error('outbox did not drain');
  };
  const pushSent: PushMessage[] = [];
  const pushSender = {
    get configured() {
      return config.pushEnabled;
    },
    send: jest.fn((message: PushMessage) => {
      pushSent.push(message);
      return Promise.resolve({
        messageId: `projects/memora/messages/${pushSent.length}`,
      });
    }),
  } satisfies PushSenderPort;
  const processPush = new ProcessPushDeliveryUseCase(repository, pushSender);
  const devices = new PushDevicesUseCases(
    new PrismaPushDeviceRepository(db.client()),
  );
  const sweeper = new SweepPendingNotificationsUseCase(
    repository,
    queue,
    pushQueue,
    config,
  );
  return {
    db,
    repository,
    config,
    published,
    publisher,
    queued,
    queue,
    pushQueued,
    pushQueue,
    enqueue,
    inbox,
    sent,
    sender,
    deliver,
    clock,
    outbox,
    dispatcher,
    newDispatcher,
    dispatch,
    pushSent,
    pushSender,
    processPush,
    devices,
    sweeper,
  };
}

const BATCH = OUTBOX_BATCH_SIZE;

function customerRequest(
  overrides: Partial<EnqueueNotificationRequest> = {},
): EnqueueNotificationRequest {
  return {
    dedupeKey: 'delivery-rebook:' + randomUUID(),
    notificationType: 'DELIVERY_REBOOK',
    recipientEmail: 'alice@example.com',
    recipientCustomerIdentityId: ALICE.customerIdentityId,
    referenceType: 'ORDER',
    referenceId: randomUUID(),
    variables: { orderCode: 'MEM-001', actionPath: '/orders/abc' },
    ...overrides,
  };
}

describe('notification inbox (phase 1)', () => {
  it('stores one inbox item plus one EMAIL delivery and still queues the email with the same template', async () => {
    const t = setup();
    const request = customerRequest();
    const result = await t.enqueue.execute(request);

    expect(result).toEqual({
      notificationId: ANY_STRING,
      status: 'PENDING',
      created: true,
    });
    expect(t.db.notifications).toHaveLength(1);
    expect(t.db.deliveries).toEqual([
      expect.objectContaining({
        notification_id: result.notificationId,
        channel: 'EMAIL',
        status: 'PENDING',
      }),
    ]);
    const row = t.db.notifications[0];
    const rendered = renderNotification(
      'DELIVERY_REBOOK',
      request.variables,
      'https://memora.test',
    );
    expect(row).toMatchObject({
      inbox_visible: true,
      event_id: request.dedupeKey,
      dedupe_key: request.dedupeKey,
      title: rendered.subject,
      body: rendered.body,
      data_json: {
        notificationId: result.notificationId,
        type: 'DELIVERY_REBOOK',
        referenceType: 'ORDER',
        referenceId: request.referenceId,
        actionPath: '/orders/abc',
      },
    });
    // Nothing leaves the service before the outbox dispatcher runs.
    expect(t.queued).toHaveLength(0);
    expect(t.published).toHaveLength(0);
    await t.dispatch();
    expect(t.queued).toEqual([
      { deliveryId: t.db.deliveries[0].id, delayMs: ANY_NUMBER },
    ]);
    expect(t.queued[0].delayMs).toBeLessThanOrEqual(0);
    expect(t.published.map((m) => m.type)).toEqual(['notification.created']);
    expect(t.published[0].recipient).toEqual({
      customerIdentityId: ALICE.customerIdentityId,
    });

    // Worker: same email content and idempotency key (the notification id) as before.
    await expect(
      t.deliver.execute(t.db.deliveries[0].id as string, false),
    ).resolves.toEqual({
      kind: 'SENT',
    });
    expect(t.sent).toEqual([
      {
        to: 'alice@example.com',
        subject: rendered.subject,
        text: rendered.body,
        idempotencyKey: result.notificationId,
      },
    ]);
    await expect(
      t.enqueue.readDeliveryStatus({
        notificationId: result.notificationId,
        orderId: request.referenceId as string,
      }),
    ).resolves.toEqual({
      status: 'SENT',
      sentAt: ANY_STRING,
    });
    // A second run of the same job is a no-op.
    await expect(
      t.deliver.execute(t.db.deliveries[0].id as string, false),
    ).resolves.toEqual({
      kind: 'SKIPPED',
    });
    expect(t.sender.send).toHaveBeenCalledTimes(1);
  });

  it('returns the existing notification for a duplicate event id without writing or publishing', async () => {
    const t = setup();
    const request = customerRequest();
    const first = await t.enqueue.execute(request);
    const outboxRows = t.db.outbox.length;
    const second = await t.enqueue.execute(request);
    expect(t.db.outbox).toHaveLength(outboxRows);
    await t.dispatch();
    expect(second).toEqual({
      notificationId: first.notificationId,
      status: 'PENDING',
      created: false,
    });
    expect(t.db.notifications).toHaveLength(1);
    expect(t.db.deliveries).toHaveLength(1);
    expect(t.queued).toHaveLength(1);
    expect(t.published).toHaveLength(1);
    await expect(
      t.enqueue.execute({ ...request, recipientEmail: 'other@example.com' }),
    ).rejects.toThrow('NOTIFICATION_DEDUPE_CONFLICT');
  });

  it('keeps Manager alerts and email-only recipients out of every inbox (decision N3)', async () => {
    const t = setup();
    await t.enqueue.execute(
      customerRequest({
        notificationType: 'UNCLAIMED_MANAGER_REVIEW',
        recipientEmail: 'manager@example.com',
        recipientCustomerIdentityId: undefined,
        recipientUserId: ALICE.userId,
        variables: { orderCode: 'MEM-1', ringLabel: 'R', actionPath: '/m' },
      }),
    );
    await t.enqueue.execute(
      customerRequest({
        notificationType: 'CLAIM_SLA_OVERDUE',
        recipientCustomerIdentityId: undefined,
        recipientUserId: ALICE.userId,
        variables: {
          claimNo: 'C-1',
          milestoneLabel: 'Tiếp nhận',
          dueAt: '2026-12-10',
          escalationNote: 'n',
          actionPath: '/c',
        },
      }),
    );
    // Guest: email only, no account ids.
    await t.enqueue.execute(
      customerRequest({ recipientCustomerIdentityId: undefined }),
    );

    expect(t.db.notifications.map((n) => n.inbox_visible)).toEqual([
      false,
      false,
      false,
    ]);
    await t.dispatch();
    expect(t.queued).toHaveLength(3);
    expect(t.published).toHaveLength(0);
    const list = await t.inbox.list(ALICE, {
      page: 0,
      limit: 20,
      unreadOnly: false,
    });
    expect(list.items).toHaveLength(0);
    expect(list.unreadCount).toBe(0);
    await expect(
      t.inbox.get(ALICE, t.db.notifications[0].id as string),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('isolates users: another user gets 404 on read, unread, detail and delete', async () => {
    const t = setup();
    const { notificationId } = await t.enqueue.execute(customerRequest());

    await expect(t.inbox.get(ALICE, notificationId)).resolves.toMatchObject({
      notificationId,
    });
    for (const call of [
      () => t.inbox.get(BOB, notificationId),
      () => t.inbox.markRead(BOB, notificationId),
      () => t.inbox.markUnread(BOB, notificationId),
      () => t.inbox.delete(BOB, notificationId),
    ]) {
      await expect(call()).rejects.toBeInstanceOf(NotFoundException);
    }
    await expect(t.inbox.markAllRead(BOB)).resolves.toEqual({ markedCount: 0 });
    expect(
      (await t.inbox.list(BOB, { page: 0, limit: 20, unreadOnly: false }))
        .items,
    ).toHaveLength(0);
    expect(t.db.notifications[0].read_at).toBeNull();
    expect(t.db.notifications[0].deleted_at).toBeNull();
  });

  it('pages newest first with a (createdAt, id) cursor, including equal timestamps', async () => {
    const t = setup();
    const base = Date.parse('2026-12-01T00:00:00.000Z');
    for (let i = 0; i < 25; i++) {
      await t.enqueue.execute(
        customerRequest(),
        // Groups of 3 share one millisecond: the id breaks the tie.
        new Date(base + Math.floor(i / 3) * 1000),
      );
    }
    const seen: string[] = [];
    let cursor: string | undefined;
    const pageSizes: number[] = [];
    do {
      const page = await t.inbox.list(ALICE, {
        page: 0,
        limit: 10,
        unreadOnly: false,
        cursor,
      });
      pageSizes.push(page.items.length);
      seen.push(...page.items.map((item) => item.notificationId));
      expect(page.unreadCount).toBe(25);
      expect(page.total).toBe(0);
      cursor = page.nextCursor;
    } while (cursor !== undefined);

    expect(pageSizes).toEqual([10, 10, 5]);
    expect(new Set(seen).size).toBe(25);
    const expected = t.db
      .sort(t.db.notifications, [{ created_at: 'desc' }, { id: 'desc' }])
      .map((n) => n.id);
    expect(seen).toEqual(expected);
    await expect(
      t.inbox.list(ALICE, {
        page: 0,
        limit: 10,
        unreadOnly: false,
        cursor: 'bad*',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('counts unread, filters by status and keeps read/unread/read-all/delete idempotent', async () => {
    const t = setup();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++)
      ids.push((await t.enqueue.execute(customerRequest())).notificationId);
    await t.dispatch();
    t.published.length = 0;

    await expect(t.inbox.countUnread(ALICE)).resolves.toEqual({
      unreadCount: 3,
    });
    const read = await t.inbox.markRead(ALICE, ids[0]);
    expect(read.readAt).toEqual(ANY_STRING);
    await t.inbox.markRead(ALICE, ids[0]);
    await expect(t.inbox.countUnread(ALICE)).resolves.toEqual({
      unreadCount: 2,
    });

    const unreadList = await t.inbox.list(ALICE, {
      page: 0,
      limit: 20,
      unreadOnly: false,
      status: 'unread',
    });
    expect(unreadList.items.map((i) => i.notificationId).sort()).toEqual(
      [ids[1], ids[2]].sort(),
    );
    const readList = await t.inbox.list(ALICE, {
      page: 0,
      limit: 20,
      unreadOnly: false,
      status: 'read',
    });
    expect(readList.items.map((i) => i.notificationId)).toEqual([ids[0]]);

    const unread = await t.inbox.markUnread(ALICE, ids[0]);
    expect(unread.readAt).toBeUndefined();
    await t.inbox.markUnread(ALICE, ids[0]);

    await expect(t.inbox.markAllRead(ALICE)).resolves.toEqual({
      markedCount: 3,
    });
    await expect(t.inbox.markAllRead(ALICE)).resolves.toEqual({
      markedCount: 0,
    });

    await expect(t.inbox.delete(ALICE, ids[1])).resolves.toEqual({
      notificationId: ids[1],
    });
    await expect(t.inbox.delete(ALICE, ids[1])).resolves.toEqual({
      notificationId: ids[1],
    });
    await expect(t.inbox.get(ALICE, ids[1])).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(
      (await t.inbox.list(ALICE, { page: 0, limit: 20, unreadOnly: false }))
        .items,
    ).toHaveLength(2);

    // One signal per real change only, each written with its change (PUBLISH_STATE).
    expect(
      t.db.outbox.filter((row) => row.kind === 'PUBLISH_STATE'),
    ).toHaveLength(4);
    await t.dispatch();
    expect(t.published.map((m) => m.type)).toEqual([
      'notification.read',
      'notification.unread',
      'notification.read_all',
      'notification.deleted',
    ]);
    expect(t.published.every((m) => m.recipient.userId === ALICE.userId)).toBe(
      true,
    );
  });

  it('keeps shipper trip notices in the shipper inbox with the same item shape (legacy page paging too)', async () => {
    const t = setup();
    const shipper: InboxActor = {
      userId: randomUUID(),
      customerIdentityId: undefined,
    };
    const tripId = randomUUID();
    const first = await t.inbox.announce({
      tripId,
      shipperUserId: shipper.userId,
      date: '2026-12-11',
    });
    const repeat = await t.inbox.announce({
      tripId,
      shipperUserId: shipper.userId,
      date: '2026-12-11',
    });
    expect(repeat).toEqual(first);
    expect(t.db.notifications).toHaveLength(1);
    expect(t.db.deliveries).toHaveLength(0);
    await t.dispatch();
    expect(t.published.map((m) => m.type)).toEqual(['notification.created']);
    expect(t.published[0].recipient).toEqual({ userId: shipper.userId });

    const legacy = await t.inbox.list(shipper, {
      page: 1,
      limit: 10,
      unreadOnly: true,
    });
    expect(legacy.total).toBe(1);
    expect(legacy.unreadCount).toBe(1);
    expect(legacy.items).toEqual([
      {
        notificationId: first.notificationId,
        notificationType: 'DELIVERY_TRIP_PUBLISHED',
        title: containing('Chuyến giao'),
        body: containing('2026-12-11'),
        referenceType: 'DELIVERY_TRIP',
        referenceId: tripId,
        createdAt: ANY_STRING,
        readAt: undefined,
      },
    ]);
    expect(
      (await t.inbox.list(ALICE, { page: 1, limit: 10, unreadOnly: false }))
        .items,
    ).toHaveLength(0);
  });

  it('sweeps stale PENDING email deliveries and marks the final failure on the delivery', async () => {
    const t = setup();
    const created = new Date(Date.now() - 10 * 60_000);
    await t.enqueue.execute(customerRequest(), created);
    await t.dispatch();
    t.queued.length = 0;
    // The job was lost after the outbox queued it (Redis restart): the sweep re-queues it.
    const sweeper = t.sweeper;
    await expect(sweeper.execute()).resolves.toBe(1);
    expect(t.queued).toEqual([
      { deliveryId: t.db.deliveries[0].id, delayMs: 0 },
    ]);

    t.sender.send.mockRejectedValueOnce(new Error('boom'));
    await expect(
      t.deliver.execute(t.db.deliveries[0].id as string, true),
    ).resolves.toEqual({ kind: 'FAILED', reason: 'EMAIL_SEND_FAILED' });
    expect(t.db.deliveries[0]).toMatchObject({
      status: 'FAILED',
      last_error: 'EMAIL_SEND_FAILED',
      attempt_count: 1,
    });
    await expect(sweeper.execute()).resolves.toBe(0);
  });

  it('handles legacy jobs that carry the notification id', async () => {
    const t = setup();
    const { notificationId } = await t.enqueue.execute(customerRequest());
    await expect(
      t.deliver.executeForNotification(notificationId, false),
    ).resolves.toEqual({
      kind: 'SENT',
    });
    expect(t.db.deliveries[0].status).toBe('SENT');
  });

  it('retention deletes expired notifications but keeps those with a PENDING delivery', async () => {
    const t = setup();
    const old = new Date(Date.now() - 200 * 86_400_000);
    const sentOld = await t.enqueue.execute(customerRequest(), old);
    await t.deliver.execute(
      t.db.deliveries.find((d) => d.notification_id === sentOld.notificationId)
        ?.id as string,
      false,
    );
    const pendingOld = await t.enqueue.execute(customerRequest(), old);
    const recent = await t.enqueue.execute(customerRequest());

    const purge = new PurgeExpiredNotificationsUseCase(t.repository, {
      retentionDays: () => Promise.resolve(180),
    });
    await expect(purge.execute()).resolves.toBe(1);
    expect(t.db.notifications.map((n) => n.id).sort()).toEqual(
      [pendingOld.notificationId, recent.notificationId].sort(),
    );
    expect(
      t.db.deliveries.some((d) => d.notification_id === sentOld.notificationId),
    ).toBe(false);
    expect(clampRetentionDays(5)).toBe(30);
    expect(clampRetentionDays(1000)).toBe(730);
    expect(clampRetentionDays(Number.NaN)).toBe(180);
  });
});

describe('phase 5 inbox-only event types (decision N4)', () => {
  const INBOX_ONLY: readonly NotificationType[] = [
    'PAYMENT_SUCCEEDED',
    'ORDER_PAYMENT_EXPIRED',
    'ORDER_CANCELLED',
    'ORDER_CANCELLATION_APPROVED',
    'ORDER_CANCELLATION_REJECTED',
    'REFUND_PAID',
    'DESIGN_APPROVED',
    'DESIGN_CHANGES_REQUESTED',
    'FINAL_QUOTE_READY',
    'ORDER_IN_PRODUCTION',
    'WORK_ORDER_ASSIGNED',
    'QC_REWORK_REQUIRED',
    'PRODUCTION_INCIDENT_RESOLVED',
  ];
  const VARIABLES = {
    orderCode: 'MEM-001',
    paymentLabel: 'đặt cọc',
    workOrderNo: 'WO-1',
    actionPath: '/orders/abc',
  };

  it('never creates an EMAIL delivery for the new types and keeps existing types emailed', () => {
    for (const type of INBOX_ONLY) {
      expect(isEmailDelivered(type)).toBe(false);
      const rendered = renderNotification(
        type,
        VARIABLES,
        'https://memora.test',
      );
      expect(rendered.subject).toMatch(/^MEMORA - /);
      expect(rendered.body).not.toContain('undefined');
    }
    expect(isEmailDelivered('DELIVERY_REBOOK')).toBe(true);
    expect(isEmailDelivered('CLAIM_SLA_OVERDUE')).toBe(true);
  });

  it('stores an inbox item without EMAIL delivery, ignores a sent email and dedupes retries', async () => {
    const t = setup();
    const request = customerRequest({
      dedupeKey: 'PAYMENT_SUCCEEDED:' + randomUUID(),
      notificationType: 'PAYMENT_SUCCEEDED',
      recipientEmail: 'alice@example.com',
      variables: {
        orderCode: 'MEM-001',
        paymentLabel: 'đặt cọc',
        actionPath: '/orders/abc',
      },
    });
    const first = await t.enqueue.execute(request);
    expect(first).toEqual({
      notificationId: ANY_STRING,
      status: 'SKIPPED',
      created: true,
    });
    await t.dispatch();
    expect(t.db.deliveries).toHaveLength(0);
    expect(t.queued).toHaveLength(0);
    expect(t.db.notifications[0]).toMatchObject({
      recipient_email: null,
      inbox_visible: true,
      notification_type: 'PAYMENT_SUCCEEDED',
    });
    expect(t.published.map((m) => m.type)).toEqual(['notification.created']);

    // Retry with the same event id (with or without the email): the same notification.
    await expect(
      t.enqueue.execute({ ...request, recipientEmail: undefined }),
    ).resolves.toEqual({
      notificationId: first.notificationId,
      status: 'SKIPPED',
      created: false,
    });
    expect(t.db.notifications).toHaveLength(1);

    const list = await t.inbox.list(ALICE, {
      page: 0,
      limit: 20,
      unreadOnly: false,
    });
    expect(list.items.map((i) => i.notificationType)).toEqual([
      'PAYMENT_SUCCEEDED',
    ]);
  });

  it('delivers staff notices to the user id and rejects an inbox-only event without account recipient', async () => {
    const t = setup();
    await t.enqueue.execute({
      dedupeKey: 'WORK_ORDER_ASSIGNED:' + randomUUID(),
      notificationType: 'WORK_ORDER_ASSIGNED',
      recipientUserId: BOB.userId,
      referenceType: 'WORK_ORDER',
      referenceId: randomUUID(),
      variables: { workOrderNo: 'WO-1' },
    });
    const list = await t.inbox.list(BOB, {
      page: 0,
      limit: 20,
      unreadOnly: false,
    });
    expect(list.items).toHaveLength(1);
    expect(t.db.deliveries).toHaveLength(0);

    await expect(
      t.enqueue.execute({
        dedupeKey: 'ORDER_CANCELLED:' + randomUUID(),
        notificationType: 'ORDER_CANCELLED',
        recipientEmail: 'guest@example.com',
        variables: { orderCode: 'MEM-1', actionPath: '/orders/abc' },
      }),
    ).rejects.toThrow('NOTIFICATION_MISSING_RECIPIENT');
    expect(t.db.notifications).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Phase 4: transactional outbox and dispatcher
// ---------------------------------------------------------------------------

function silenceWarnings() {
  return jest
    .spyOn(Logger.prototype, 'warn')
    .mockImplementation(() => undefined);
}

function createdFor(customerIdentityId: string | undefined): unknown {
  return expect.objectContaining({
    type: 'notification.created',
    recipient: { customerIdentityId },
  });
}

function outboxRow(t: ReturnType<typeof setup>, kind: string): Row {
  const row = t.db.outbox.find((r) => r.kind === kind);
  if (row === undefined) throw new Error(`no ${kind} row`);
  return row;
}

describe('notification outbox (phase 4)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('writes the notification, its EMAIL delivery and its outbox rows in one transaction, and rolls them back together', async () => {
    const t = setup();
    const { notificationId } = await t.enqueue.execute(customerRequest());

    expect(t.db.outbox.map((r) => r.kind).sort()).toEqual([
      'ENQUEUE_EMAIL',
      'PUBLISH_CREATED',
    ]);
    expect(
      t.db.outbox.every(
        (r) => r.notification_id === notificationId && r.status === 'PENDING',
      ),
    ).toBe(true);
    expect(outboxRow(t, 'ENQUEUE_EMAIL').payload_json).toEqual({
      deliveryId: t.db.deliveries[0].id,
      dueAt: ANY_STRING,
    });
    expect(outboxRow(t, 'PUBLISH_CREATED').payload_json).toEqual({
      message: createdFor(ALICE.customerIdentityId),
    });
    // The outbox never carries the email address or the email body.
    const payloads = JSON.stringify(t.db.outbox.map((r) => r.payload_json));
    expect(payloads).not.toContain('alice@example.com');
    expect(payloads).not.toContain(t.db.notifications[0].body as string);

    // Outbox write fails: the notification and its delivery are not kept either.
    t.db.failNextOutboxWrite = true;
    await expect(t.enqueue.execute(customerRequest())).rejects.toThrow(
      'outbox write failed',
    );
    expect(t.db.notifications).toHaveLength(1);
    expect(t.db.deliveries).toHaveLength(1);
    expect(t.db.outbox).toHaveLength(2);

    await t.dispatch();
    for (const row of t.db.outbox) {
      expect(row).toMatchObject({
        status: 'DONE',
        locked_by: null,
        locked_until: null,
        processed_at: ANY_DATE,
      });
    }
  });

  it('records each read/unread/read-all/delete change with its PUBLISH_STATE row and nothing on a repeat', async () => {
    const t = setup();
    const { notificationId } = await t.enqueue.execute(customerRequest());
    const before = t.db.outbox.length;
    await t.inbox.markRead(ALICE, notificationId);
    await t.inbox.markRead(ALICE, notificationId);
    await t.inbox.markAllRead(ALICE);
    await t.inbox.markUnread(ALICE, notificationId);
    await t.inbox.markAllRead(ALICE);
    await t.inbox.delete(ALICE, notificationId);
    await t.inbox.delete(ALICE, notificationId);
    const state = t.db.outbox.slice(before);
    expect(state.map((r) => r.kind)).toEqual(Array(4).fill('PUBLISH_STATE'));
    expect(state.map((r) => r.notification_id)).toEqual([
      notificationId,
      notificationId,
      null,
      notificationId,
    ]);
    await t.dispatch();
    expect(t.published.map((m) => m.type)).toEqual([
      'notification.created',
      'notification.read',
      'notification.unread',
      'notification.read_all',
      'notification.deleted',
    ]);
  });

  it('retries a failed row with a growing delay, then marks it FAILED after 10 attempts, without blocking other rows', async () => {
    const warn = silenceWarnings();
    const t = setup();
    const { notificationId } = await t.enqueue.execute(customerRequest());
    const redisDown = Object.assign(new Error('connection refused'), {
      name: 'RedisDown',
    });
    t.publisher.publish.mockRejectedValue(redisDown);

    await t.dispatcher.runOnce();
    // The email row of the same batch is not held back by the failing publish.
    expect(outboxRow(t, 'ENQUEUE_EMAIL').status).toBe('DONE');
    expect(t.queued).toHaveLength(1);
    const row = outboxRow(t, 'PUBLISH_CREATED');
    expect(row).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      last_error: 'RedisDown',
      locked_by: null,
    });
    const delays = [(row.available_at as Date).getTime() - Date.now()];
    // Not due before its delay.
    await expect(t.dispatcher.runOnce()).resolves.toBe(0);

    for (let attempt = 2; attempt < OUTBOX_MAX_ATTEMPTS; attempt++) {
      t.clock.advance(11 * 60_000);
      await expect(t.dispatcher.runOnce()).resolves.toBe(1);
      delays.push((row.available_at as Date).getTime() - Date.now());
    }
    const expected = [5, 10, 20, 40, 80, 160, 320, 600, 600].map(
      (s) => s * 1000,
    );
    expect(delays).toHaveLength(expected.length);
    delays.forEach((delay, index) => {
      expect(delay).toBeLessThanOrEqual(expected[index]);
      expect(delay).toBeGreaterThan(expected[index] - 2000);
    });
    expect(expected.map((_, index) => outboxBackoffMs(index + 1))).toEqual(
      expected,
    );

    t.clock.advance(11 * 60_000);
    await t.dispatcher.runOnce();
    expect(row).toMatchObject({
      status: 'FAILED',
      attempts: OUTBOX_MAX_ATTEMPTS,
      last_error: 'RedisDown',
      locked_by: null,
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(
        new RegExp(`notification ${notificationId}.*FAILED after 10 attempts`),
      ),
    );
    t.clock.advance(60 * 60_000);
    await expect(t.dispatcher.runOnce()).resolves.toBe(0);
    await expect(t.dispatcher.summary()).resolves.toEqual({
      pending: 0,
      failed: 1,
      failedDeliveries: 0,
    });
  });

  it('lets several dispatchers share the outbox: every row is performed exactly once', async () => {
    const t = setup();
    for (let i = 0; i < 60; i++) await t.enqueue.execute(customerRequest());
    const dispatchers = [
      t.newDispatcher(),
      t.newDispatcher(),
      t.newDispatcher(),
    ];
    expect(new Set(dispatchers.map((d) => d.workerId)).size).toBe(3);

    const firstRound = await Promise.all(dispatchers.map((d) => d.runOnce()));
    expect(firstRound).toEqual([BATCH, BATCH, 120 - 2 * BATCH]);
    for (;;) {
      const claimed = await Promise.all(dispatchers.map((d) => d.runOnce()));
      if (claimed.every((count) => count === 0)) break;
    }
    expect(t.queued).toHaveLength(60);
    expect(new Set(t.queued.map((job) => job.deliveryId)).size).toBe(60);
    expect(t.published).toHaveLength(60);
    expect(
      new Set(
        t.published.map((m) =>
          m.type === 'notification.created' ? m.data.notificationId : '',
        ),
      ).size,
    ).toBe(60);
    expect(t.db.outbox.every((r) => r.status === 'DONE')).toBe(true);
  });

  it('takes over a row whose lease expired and ignores the late result of the first dispatcher', async () => {
    const t = setup();
    await t.enqueue.execute(customerRequest());
    // A dispatcher claims both rows, then its process dies.
    const claimed = await t.outbox.claim({
      workerId: 'crashed-instance',
      leaseMs: OUTBOX_LEASE_MS,
      limit: 10,
      kinds: ['PUBLISH_CREATED', 'ENQUEUE_EMAIL'],
    });
    expect(claimed).toHaveLength(2);
    await expect(t.dispatcher.runOnce()).resolves.toBe(0);

    t.clock.advance(OUTBOX_LEASE_MS + 1_000);
    await expect(t.dispatcher.runOnce()).resolves.toBe(2);
    expect(t.db.outbox.every((r) => r.status === 'DONE')).toBe(true);
    expect(t.queued).toHaveLength(1);
    expect(t.published).toHaveLength(1);
    await expect(
      t.outbox.complete(claimed[0].id, 'crashed-instance', new Date()),
    ).resolves.toBe(false);
    await expect(
      t.outbox.fail(claimed[0].id, 'crashed-instance', {
        attempts: 1,
        error: 'late',
      }),
    ).resolves.toBe(false);
    expect(t.db.outbox.every((r) => r.status === 'DONE')).toBe(true);
  });

  it('without QUEUE_REDIS_* keeps email rows PENDING and settles realtime rows (dropped as before)', async () => {
    const t = setup({ redis: false });
    await t.enqueue.execute(customerRequest());
    await t.dispatch();
    expect(t.publisher.publish).not.toHaveBeenCalled();
    expect(outboxRow(t, 'PUBLISH_CREATED').status).toBe('DONE');
    expect(outboxRow(t, 'ENQUEUE_EMAIL')).toMatchObject({
      status: 'PENDING',
      attempts: 0,
      locked_by: null,
    });
  });

  it('fails a row with an unreadable payload at once', async () => {
    const warn = silenceWarnings();
    const t = setup();
    t.db.insert('outbox', {
      kind: 'ENQUEUE_EMAIL',
      notification_id: randomUUID(),
      payload_json: { deliveryId: 42 },
    });
    await t.dispatch();
    expect(t.db.outbox[0]).toMatchObject({
      status: 'FAILED',
      attempts: 1,
      last_error: 'INVALID_PAYLOAD',
    });
    expect(t.queued).toHaveLength(0);
    expect(warn).toHaveBeenCalled();
  });

  it('purges DONE rows older than 7 days and reports pending / FAILED counts', async () => {
    const t = setup();
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
    for (const processed of [daysAgo(8), daysAgo(9), daysAgo(1)])
      t.db.insert('outbox', {
        kind: 'PUBLISH_STATE',
        status: 'DONE',
        processed_at: processed,
      });
    t.db.insert('outbox', { kind: 'ENQUEUE_EMAIL', status: 'FAILED' });
    t.db.insert('outbox', { kind: 'ENQUEUE_EMAIL', status: 'PENDING' });
    const notificationId = randomUUID();
    t.db.insert('deliveries', {
      notification_id: notificationId,
      channel: 'EMAIL',
      status: 'FAILED',
    });
    t.db.insert('deliveries', {
      notification_id: notificationId,
      channel: 'PUSH',
      status: 'FAILED',
      updated_at: daysAgo(2),
    });

    await expect(t.dispatcher.purgeDone()).resolves.toBe(2);
    expect(t.db.outbox.map((r) => r.status).sort()).toEqual([
      'DONE',
      'FAILED',
      'PENDING',
    ]);
    await expect(t.dispatcher.summary()).resolves.toEqual({
      pending: 1,
      failed: 1,
      failedDeliveries: 1,
    });
  });

  it('claims with one FOR UPDATE SKIP LOCKED statement and a lease on the database clock', async () => {
    const calls: { sql: string; values: unknown[] }[] = [];
    const prisma = {
      $queryRaw: jest.fn(
        (strings: TemplateStringsArray, ...values: unknown[]) => {
          calls.push({ sql: strings.join('$'), values });
          return Promise.resolve([
            {
              id: 'row-1',
              notification_id: null,
              kind: 'PUBLISH_STATE',
              payload_json: { message: {} },
              attempts: 2,
            },
          ]);
        },
      ),
    };
    const repository = new PrismaNotificationOutboxRepository(
      prisma as unknown as PrismaService,
    );
    await expect(
      repository.claim({
        workerId: 'worker-1',
        leaseMs: OUTBOX_LEASE_MS,
        limit: BATCH,
        kinds: ['PUBLISH_STATE', 'ENQUEUE_EMAIL'],
      }),
    ).resolves.toEqual([
      {
        id: 'row-1',
        kind: 'PUBLISH_STATE',
        notificationId: null,
        payload: { message: {} },
        attempts: 2,
      },
    ]);
    const sql = calls[0].sql.replace(/\s+/g, ' ');
    for (const part of [
      "WHERE c.status = 'PENDING'",
      'AND c.available_at <= now()',
      'AND (c.locked_until IS NULL OR c.locked_until < now())',
      'ORDER BY c.available_at, c.id',
      'FOR UPDATE SKIP LOCKED',
      'SET locked_by = $, locked_until = now() + ($::int',
    ])
      expect(sql).toContain(part);
    expect(calls[0].values[0]).toBe('worker-1');
    expect(calls[0].values[1]).toBe(OUTBOX_LEASE_MS);
    expect((calls[0].values[2] as Prisma.Sql).values).toEqual([
      'PUBLISH_STATE',
      'ENQUEUE_EMAIL',
    ]);
    expect(calls[0].values[3]).toBe(BATCH);
    await expect(
      repository.claim({
        workerId: 'worker-1',
        leaseMs: OUTBOX_LEASE_MS,
        limit: BATCH,
        kinds: [],
      }),
    ).resolves.toEqual([]);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Phase 3: FCM push and push devices
// ---------------------------------------------------------------------------

let tokenSeq = 0;
function fcmToken(): string {
  tokenSeq += 1;
  return `fcm-token:${tokenSeq}-${randomUUID()}`;
}

async function registerDevice(
  t: ReturnType<typeof setup>,
  actor: InboxActor,
  overrides: Partial<{
    installationId: string;
    fcmToken: string;
    platform: 'IOS' | 'ANDROID';
    appVersion: string;
  }> = {},
) {
  const installationId = overrides.installationId ?? `install-${randomUUID()}`;
  await t.devices.register(actor, {
    installationId,
    fcmToken: overrides.fcmToken ?? fcmToken(),
    platform: overrides.platform ?? 'ANDROID',
    ...(overrides.appVersion !== undefined && {
      appVersion: overrides.appVersion,
    }),
  });
  const row = t.db.devices.find((d) => d.installation_id === installationId);
  if (row === undefined) throw new Error('device not stored');
  return row;
}

function pushDeliveries(t: ReturnType<typeof setup>, notificationId?: string) {
  return t.db.deliveries.filter(
    (d) =>
      d.channel === 'PUSH' &&
      (notificationId === undefined || d.notification_id === notificationId),
  );
}

function configWith(values: Record<string, unknown>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

const QUEUE_REDIS = { host: 'redis', port: 6379 };

describe('push notifications (phase 3)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('creates no PUSH delivery and never calls FCM while push is disabled', async () => {
    const t = setup({ pushEnabled: false });
    await registerDevice(t, ALICE);
    await t.enqueue.execute(customerRequest());
    await t.inbox.announce({
      tripId: randomUUID(),
      shipperUserId: ALICE.userId,
      date: '2026-12-11',
    });
    expect(pushDeliveries(t)).toHaveLength(0);
    expect(t.db.outbox.some((r) => r.kind === 'ENQUEUE_PUSH')).toBe(false);
    await t.dispatch();
    expect(t.pushQueued).toHaveLength(0);
    expect(t.pushSender.send).not.toHaveBeenCalled();

    // Push settings: anything missing keeps push off and the service boots.
    const logger = { warn: jest.fn(), log: jest.fn() };
    expect(resolvePushSettings(configWith({}), logger)).toEqual({
      enabled: false,
      serviceAccountFile: undefined,
    });
    expect(
      resolvePushSettings(
        configWith({
          'experience.pushEnabled': true,
          'experience.knowledgeQueue': QUEUE_REDIS,
        }),
        logger,
      ).enabled,
    ).toBe(false);
    expect(
      resolvePushSettings(
        configWith({
          'experience.pushEnabled': true,
          'experience.firebaseServiceAccountFile': `${__filename}.missing.json`,
          'experience.knowledgeQueue': QUEUE_REDIS,
        }),
        logger,
      ).enabled,
    ).toBe(false);
    expect(
      resolvePushSettings(
        configWith({
          'experience.pushEnabled': true,
          'experience.firebaseServiceAccountFile': __filename,
        }),
        logger,
      ).enabled,
    ).toBe(false);
    expect(logger.warn).toHaveBeenCalledTimes(3);
    for (const [line] of logger.warn.mock.calls as [string][])
      expect(line).not.toContain(__filename);
    expect(
      resolvePushSettings(
        configWith({
          'experience.pushEnabled': true,
          'experience.firebaseServiceAccountFile': __filename,
          'experience.knowledgeQueue': QUEUE_REDIS,
        }),
        logger,
      ),
    ).toEqual({ enabled: true, serviceAccountFile: __filename });
    expect(new DisabledPushSender().configured).toBe(false);

    // Env: PUSH_ENABLED defaults to false.
    const env = {
      NODE_ENV: 'development',
      EXPERIENCE_DATABASE_URL: 'postgresql://app:secret@localhost:5432/memora',
      EXPERIENCE_INTERNAL_GRPC_SECRET: 'x'.repeat(32),
    };
    expect(validateExperienceEnv(env).PUSH_ENABLED).toBe(false);
    expect(
      validateExperienceEnv({
        ...env,
        PUSH_ENABLED: 'true',
        FIREBASE_SERVICE_ACCOUNT_FILE: '/opt/memora/secrets/firebase.json',
      }),
    ).toMatchObject({
      PUSH_ENABLED: true,
      FIREBASE_SERVICE_ACCOUNT_FILE: '/opt/memora/secrets/firebase.json',
    });
  });

  it('sends one PUSH per active device of the recipient (user id or customer identity) with title, body and ids only', async () => {
    const t = setup({ pushEnabled: true });
    const ios = await registerDevice(t, ALICE, { platform: 'IOS' });
    const android = await registerDevice(t, ALICE);
    const old = await registerDevice(t, ALICE);
    await t.devices.unregister(ALICE, old.installation_id as string);
    await registerDevice(t, BOB);

    // Addressed to Alice's customer identity: matched through the identity stored on her devices.
    const request = customerRequest();
    const { notificationId } = await t.enqueue.execute(request);
    const deliveries = pushDeliveries(t, notificationId);
    expect(deliveries.map((d) => d.push_device_id).sort()).toEqual(
      [ios.id, android.id].sort(),
    );
    expect(t.db.outbox.filter((r) => r.kind === 'ENQUEUE_PUSH')).toHaveLength(
      2,
    );

    await t.dispatch();
    expect(t.pushQueued.map((job) => job.deliveryId).sort()).toEqual(
      deliveries.map((d) => d.id).sort(),
    );
    for (const job of t.pushQueued) {
      await expect(
        t.processPush.execute(job.deliveryId, false),
      ).resolves.toEqual({ kind: 'SENT' });
      // A repeated job (same delivery id) sends nothing more.
      await expect(
        t.processPush.execute(job.deliveryId, false),
      ).resolves.toEqual({ kind: 'SKIPPED' });
    }
    expect(t.pushSender.send).toHaveBeenCalledTimes(2);
    const notification = t.db.notifications[0];
    expect(t.pushSent.map((m) => m.token).sort()).toEqual(
      [ios.fcm_token, android.fcm_token].sort(),
    );
    for (const message of t.pushSent)
      expect(message).toEqual({
        token: ANY_STRING,
        title: notification.title,
        body: notification.body,
        data: {
          notificationId,
          type: 'DELIVERY_REBOOK',
          referenceType: 'ORDER',
          referenceId: request.referenceId,
        },
      });
    expect(
      pushDeliveries(t, notificationId).every(
        (d) =>
          d.status === 'SENT' &&
          typeof d.provider_message_id === 'string' &&
          d.attempt_count === 1,
      ),
    ).toBe(true);

    // Manager alerts are not in the inbox, so they get no push (decision N2/N3).
    await t.enqueue.execute(
      customerRequest({
        notificationType: 'UNCLAIMED_MANAGER_REVIEW',
        recipientCustomerIdentityId: undefined,
        recipientUserId: ALICE.userId,
        variables: { orderCode: 'MEM-1', ringLabel: 'R', actionPath: '/m' },
      }),
    );
    expect(pushDeliveries(t)).toHaveLength(2);

    // A user-id recipient (shipper notice) gets push on that user's devices.
    await t.inbox.announce({
      tripId: randomUUID(),
      shipperUserId: BOB.userId,
      date: '2026-12-11',
    });
    expect(pushDeliveries(t)).toHaveLength(3);
  });

  it('deactivates a rejected token and retries a transient error, each device independently', async () => {
    const warn = silenceWarnings();
    const t = setup({ pushEnabled: true });
    const first = await registerDevice(t, ALICE);
    const second = await registerDevice(t, ALICE);
    const { notificationId } = await t.enqueue.execute(customerRequest());
    await t.dispatch();
    const deliveryOf = (device: Row) =>
      pushDeliveries(t, notificationId).find(
        (d) => d.push_device_id === device.id,
      ) as Row;

    t.pushSender.send.mockRejectedValueOnce(
      classifyFirebaseMessagingError({
        code: 'messaging/registration-token-not-registered',
      }),
    );
    await expect(
      t.processPush.execute(deliveryOf(first).id as string, false),
    ).resolves.toEqual({ kind: 'SKIPPED' });
    expect(deliveryOf(first)).toMatchObject({
      status: 'SKIPPED',
      last_error: 'PUSH_TOKEN_INVALID',
    });
    expect(first.active).toBe(false);

    t.pushSender.send.mockRejectedValueOnce(
      new PushSendError('TRANSIENT', 'server-unavailable'),
    );
    await expect(
      t.processPush.execute(deliveryOf(second).id as string, false),
    ).rejects.toBeInstanceOf(PushSendError);
    expect(deliveryOf(second)).toMatchObject({
      status: 'PENDING',
      attempt_count: 1,
    });
    expect(second.active).toBe(true);
    await expect(
      t.processPush.execute(deliveryOf(second).id as string, false),
    ).resolves.toEqual({ kind: 'SENT' });
    expect(deliveryOf(second).attempt_count).toBe(2);
    expect(warn).toHaveBeenCalledWith(containing(notificationId));

    // The next notification goes to the remaining active device only.
    const next = await t.enqueue.execute(customerRequest());
    expect(
      pushDeliveries(t, next.notificationId).map((d) => d.push_device_id),
    ).toEqual([second.id]);

    // A token registered again after the rejection is not deactivated by a late result.
    await t.devices.register(ALICE, {
      installationId: first.installation_id as string,
      fcmToken: 'fcm-token:fresh-' + randomUUID(),
      platform: 'ANDROID',
    });
    await expect(
      t.repository.deactivatePushDevice(
        first.id as string,
        'fcm-token:stale-value-000000',
        new Date(),
      ),
    ).resolves.toBe(false);
    expect(first.active).toBe(true);
  });

  it('records FAILED on the last transient attempt or on a permanent error', async () => {
    silenceWarnings();
    const t = setup({ pushEnabled: true });
    await registerDevice(t, ALICE);
    await registerDevice(t, ALICE);
    await t.enqueue.execute(customerRequest());
    const [one, two] = pushDeliveries(t);

    t.pushSender.send.mockRejectedValueOnce(new Error('socket hang up'));
    await expect(
      t.processPush.execute(one.id as string, true),
    ).resolves.toEqual({
      kind: 'FAILED',
      reason: 'PUSH_SEND_FAILED:Error',
    });
    t.pushSender.send.mockRejectedValueOnce(
      classifyFirebaseMessagingError({
        code: 'messaging/mismatched-credential',
      }),
    );
    await expect(
      t.processPush.execute(two.id as string, false),
    ).resolves.toEqual({
      kind: 'FAILED',
      reason: 'PUSH_SEND_FAILED:mismatched-credential',
    });
    expect([one.status, two.status]).toEqual(['FAILED', 'FAILED']);
    expect(t.db.devices.every((d) => d.active === true)).toBe(true);
  });

  it('skips a pending push after the installation moved to another account, and after logout', async () => {
    const t = setup({ pushEnabled: true });
    const phone = await registerDevice(t, ALICE, {
      installationId: 'shared-phone-0001',
    });
    await t.enqueue.execute(customerRequest());
    const [pending] = pushDeliveries(t);

    // Alice signs out, Bob signs in on the same phone: the installation moves to Bob.
    await t.devices.register(BOB, {
      installationId: 'shared-phone-0001',
      fcmToken: phone.fcm_token as string,
      platform: 'ANDROID',
    });
    expect(t.db.devices).toHaveLength(1);
    expect(phone).toMatchObject({
      user_id: BOB.userId,
      customer_identity_id: null,
      active: true,
    });
    await expect(
      t.processPush.execute(pending.id as string, false),
    ).resolves.toEqual({ kind: 'SKIPPED' });
    expect(pending.last_error).toBe('PUSH_DEVICE_REASSIGNED');
    expect(t.pushSender.send).not.toHaveBeenCalled();

    // Bob signs out: no push for him either.
    await t.devices.unregister(BOB, 'shared-phone-0001');
    await t.inbox.announce({
      tripId: randomUUID(),
      shipperUserId: BOB.userId,
      date: '2026-12-11',
    });
    expect(pushDeliveries(t)).toHaveLength(1);
  });

  it('skips push rows written before push was turned off', async () => {
    const t = setup({ pushEnabled: true });
    await registerDevice(t, ALICE);
    await t.enqueue.execute(customerRequest());
    t.config.pushEnabled = false;
    await t.dispatch();
    expect(t.pushQueued).toHaveLength(0);
    expect(pushDeliveries(t)[0]).toMatchObject({
      status: 'SKIPPED',
      last_error: 'PUSH_DISABLED',
    });
    expect(outboxRow(t, 'ENQUEUE_PUSH').status).toBe('DONE');
  });

  it('classifies Firebase errors into token, transient and permanent failures', () => {
    const kind = (code?: string) =>
      classifyFirebaseMessagingError(
        code === undefined ? new Error('x') : { code },
      ).kind;
    for (const code of [
      'messaging/registration-token-not-registered',
      'messaging/invalid-registration-token',
      'messaging/invalid-argument',
    ])
      expect(kind(code)).toBe('TOKEN_INVALID');
    for (const code of [
      'messaging/server-unavailable',
      'messaging/internal-error',
      'messaging/message-rate-exceeded',
      'messaging/device-message-rate-exceeded',
      'messaging/unknown-error',
      'app/network-timeout',
      undefined,
    ])
      expect(kind(code)).toBe('TRANSIENT');
    for (const code of [
      'messaging/mismatched-credential',
      'messaging/third-party-auth-error',
      'app/invalid-credential',
    ])
      expect(kind(code)).toBe('PERMANENT');
    expect(
      classifyFirebaseMessagingError({
        code: 'messaging/registration-token-not-registered',
      }).code,
    ).toBe('registration-token-not-registered');
  });

  it('re-queues PENDING push deliveries whose job was lost', async () => {
    const t = setup({ pushEnabled: true });
    await registerDevice(t, ALICE);
    await t.enqueue.execute(
      customerRequest(),
      new Date(Date.now() - 10 * 60_000),
    );
    await t.dispatch();
    t.queued.length = 0;
    t.pushQueued.length = 0;
    await expect(t.sweeper.execute()).resolves.toBe(2);
    expect(t.pushQueued).toEqual([
      { deliveryId: pushDeliveries(t)[0].id, delayMs: 0 },
    ]);
  });
});

describe('push devices (phase 3)', () => {
  const TOKEN_A = 'fcm-token:aaaaaaaaaaaaaaaaaaaaaaaa';
  const TOKEN_B = 'fcm-token:bbbbbbbbbbbbbbbbbbbbbbbb';

  it('upserts by installation id: a new token replaces the old one and the token is never returned', async () => {
    const t = setup();
    const first = await t.devices.register(ALICE, {
      installationId: 'install-0001',
      fcmToken: TOKEN_A,
      platform: 'IOS',
      appVersion: '1.0.0',
    });
    expect(first).toEqual({
      installationId: 'install-0001',
      platform: 'IOS',
      appVersion: '1.0.0',
      registeredAt: ANY_STRING,
    });
    expect(JSON.stringify(first)).not.toContain(TOKEN_A);

    const again = await t.devices.register(ALICE, {
      installationId: 'install-0001',
      fcmToken: TOKEN_B,
      platform: 'IOS',
      appVersion: '',
    });
    expect(again).toEqual({
      installationId: 'install-0001',
      platform: 'IOS',
      registeredAt: ANY_STRING,
    });
    expect(t.db.devices).toHaveLength(1);
    expect(t.db.devices[0]).toMatchObject({
      user_id: ALICE.userId,
      customer_identity_id: ALICE.customerIdentityId,
      fcm_token: TOKEN_B,
      app_version: null,
      active: true,
    });
  });

  it('moves an installation to the user who registers it and retires another installation holding the same token', async () => {
    const t = setup();
    await t.devices.register(ALICE, {
      installationId: 'install-0001',
      fcmToken: TOKEN_A,
      platform: 'ANDROID',
    });
    await t.devices.register(BOB, {
      installationId: 'install-0001',
      fcmToken: TOKEN_A,
      platform: 'ANDROID',
    });
    expect(t.db.devices).toHaveLength(1);
    expect(t.db.devices[0]).toMatchObject({
      user_id: BOB.userId,
      customer_identity_id: null,
    });

    // Reinstall: same FCM token under a new installation id.
    await t.devices.register(BOB, {
      installationId: 'install-0002',
      fcmToken: TOKEN_A,
      platform: 'ANDROID',
    });
    const [old, current] = t.db.devices;
    expect(old).toMatchObject({
      installation_id: 'install-0001',
      active: false,
      fcm_token: `retired:${old.id as string}`,
    });
    expect(current).toMatchObject({
      installation_id: 'install-0002',
      user_id: BOB.userId,
      fcm_token: TOKEN_A,
      active: true,
    });
  });

  it("unregisters only the owner's installation (404 otherwise) and is idempotent for the owner", async () => {
    const t = setup();
    await t.devices.register(ALICE, {
      installationId: 'install-0001',
      fcmToken: TOKEN_A,
      platform: 'IOS',
    });
    await expect(
      t.devices.unregister(BOB, 'install-0001'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      t.devices.unregister(ALICE, 'install-9999'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(t.db.devices[0].active).toBe(true);

    await expect(t.devices.unregister(ALICE, 'install-0001')).resolves.toEqual({
      installationId: 'install-0001',
    });
    await expect(t.devices.unregister(ALICE, 'install-0001')).resolves.toEqual({
      installationId: 'install-0001',
    });
    expect(t.db.devices[0].active).toBe(false);
    await expect(t.devices.unregister(ALICE, 'x/1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects an invalid installation id, token, platform or app version', async () => {
    const t = setup();
    const valid = {
      installationId: 'install-0001',
      fcmToken: TOKEN_A,
      platform: 'IOS' as const,
    };
    for (const invalid of [
      { ...valid, installationId: 'short' },
      { ...valid, installationId: 'install/0001' },
      { ...valid, fcmToken: 'has a space in the token value' },
      { ...valid, fcmToken: 'too-short' },
      { ...valid, platform: 'WEB' as unknown as 'IOS' },
      { ...valid, appVersion: 'v'.repeat(41) },
      { ...valid, appVersion: '1.0\n' + 'x' },
    ])
      await expect(t.devices.register(ALICE, invalid)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    expect(t.db.devices).toHaveLength(0);
  });
});
