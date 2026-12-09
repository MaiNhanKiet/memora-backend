import { randomUUID } from 'node:crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type {
  EnqueueNotificationRequest,
  NotificationRealtimeMessage,
  NotificationType,
} from '@app/contracts';
import { Prisma } from '../../../../generated/prisma/client';
import type { PrismaService } from '../../../persistence/prisma/prisma.service';
import { EnqueueNotificationUseCase } from './application/enqueue-notification.use-case';
import {
  InAppNotificationsUseCases,
  type InboxActor,
} from './application/in-app-notifications.use-cases';
import type { NotificationQueuePort } from './application/notification-queue.port';
import type { NotificationRealtimePublisherPort } from './application/notification-realtime.port';
import { NotificationRealtimeSignals } from './application/notification-realtime-signals';
import { clampRetentionDays } from './application/notification-retention.port';
import { ProcessNotificationDeliveryUseCase } from './application/process-notification-delivery.use-case';
import { PurgeExpiredNotificationsUseCase } from './application/purge-expired-notifications.use-case';
import { SweepPendingNotificationsUseCase } from './application/sweep-pending-notifications.use-case';
import { isEmailDelivered } from './domain/notification-inbox-policy';
import { renderNotification } from './domain/notification-templates';
import { PrismaNotificationRepository } from './infrastructure/prisma-notification.repository';

// ---------------------------------------------------------------------------
// In-memory stand-in for the Prisma calls the repository makes. It evaluates the real `where`
// objects the repository builds (AND/OR, equality, null, not, lt/lte, in, relation none), so the
// owner scoping, cursor and retention conditions are exercised as written.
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

class FakeDb {
  notifications: Row[] = [];
  deliveries: Row[] = [];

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
    return out;
  }

  unique(table: Row[], row: Row, keys: string[]): void {
    for (const key of keys) {
      if (row[key] !== null && table.some((r) => r[key] === row[key]))
        throw new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
        });
    }
  }

  insertNotification(data: Row): Row {
    const { notification_deliveries: nested, ...fields } = data as Row & {
      notification_deliveries?: { create: Row };
    };
    const row: Row = {
      read_at: null,
      deleted_at: null,
      recipient_user_id: null,
      recipient_customer_identity_id: null,
      recipient_email: null,
      reference_type: null,
      reference_id: null,
      inbox_visible: false,
      data_json: {},
      created_at: new Date(),
      ...fields,
    };
    this.unique(this.notifications, row, ['id', 'event_id', 'dedupe_key']);
    this.notifications.push(row);
    if (nested)
      this.insertDelivery({ ...nested.create, notification_id: row.id });
    return row;
  }

  insertDelivery(data: Row): Row {
    const row: Row = {
      id: randomUUID(),
      push_device_id: null,
      attempt_count: 0,
      last_error: null,
      sent_at: null,
      scheduled_at: null,
      created_at: new Date(),
      ...data,
    };
    this.deliveries.push(row);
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

  model(table: () => Row[]) {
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
        table().filter((r) => this.matches(r, args.where)),
        args.orderBy,
      )
        .slice(args.skip ?? 0)
        .slice(0, args.take ?? undefined)
        .map((r) => this.withIncludes(r, args.include));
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
          table().filter((r) => this.matches(r, args?.where)).length,
        ),
      updateMany: (args: { where: Where; data: Row }) => {
        const rows = table().filter((r) => this.matches(r, args.where));
        rows.forEach((r) => this.update(r, args.data));
        return Promise.resolve({ count: rows.length });
      },
    };
  }

  client(): PrismaService {
    const notifications = {
      ...this.model(() => this.notifications),
      create: (args: { data: Row; include?: Record<string, unknown> }) => {
        try {
          const row = this.insertNotification(args.data);
          return Promise.resolve(this.withIncludes(row, args.include));
        } catch (error) {
          return Promise.reject(error as Error);
        }
      },
      createMany: (args: { data: Row; skipDuplicates?: boolean }) => {
        if (
          args.skipDuplicates &&
          this.notifications.some((n) => n.event_id === args.data.event_id)
        )
          return Promise.resolve({ count: 0 });
        this.insertNotification(args.data);
        return Promise.resolve({ count: 1 });
      },
      deleteMany: (args: { where: Where }) => {
        const doomed = this.notifications.filter((r) =>
          this.matches(r, args.where),
        );
        const ids = new Set(doomed.map((r) => r.id));
        this.notifications = this.notifications.filter((r) => !ids.has(r.id));
        this.deliveries = this.deliveries.filter(
          (d) => !ids.has(d.notification_id),
        );
        return Promise.resolve({ count: doomed.length });
      },
    };
    const client = {
      notifications,
      notification_deliveries: this.model(() => this.deliveries),
      $transaction: (arg: unknown) =>
        typeof arg === 'function'
          ? (arg as (tx: unknown) => Promise<unknown>)(client)
          : Promise.all(arg as Promise<unknown>[]),
    };
    return client as unknown as PrismaService;
  }
}

// ---------------------------------------------------------------------------

const ANY_STRING: unknown = expect.any(String);
const containing = (text: string): unknown => expect.stringContaining(text);

const ALICE: InboxActor = {
  userId: randomUUID(),
  customerIdentityId: randomUUID(),
};
const BOB: InboxActor = { userId: randomUUID(), customerIdentityId: undefined };

function setup() {
  const db = new FakeDb();
  const repository = new PrismaNotificationRepository(db.client());
  const published: NotificationRealtimeMessage[] = [];
  const publisher: NotificationRealtimePublisherPort = {
    available: true,
    publish: (message) => {
      published.push(message);
      return Promise.resolve();
    },
  };
  const signals = new NotificationRealtimeSignals(publisher);
  const queued: { deliveryId: string; delayMs: number }[] = [];
  const queue: NotificationQueuePort = {
    available: true,
    enqueue: (job) => {
      queued.push(job);
      return Promise.resolve();
    },
  };
  const enqueue = new EnqueueNotificationUseCase(
    repository,
    queue,
    { webBaseUrl: 'https://memora.test' },
    signals,
  );
  const inbox = new InAppNotificationsUseCases(repository, signals);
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
  return {
    db,
    repository,
    published,
    queued,
    enqueue,
    inbox,
    sent,
    sender,
    deliver,
    queue,
  };
}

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
    expect(t.queued).toEqual([
      { deliveryId: t.db.deliveries[0].id, delayMs: 0 },
    ]);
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
    const second = await t.enqueue.execute(request);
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

    // One signal per real change only.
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
    t.queued.length = 0;
    const sweeper = new SweepPendingNotificationsUseCase(t.repository, t.queue);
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
