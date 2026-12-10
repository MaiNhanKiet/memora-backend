import { randomUUID } from 'node:crypto';
import { of, throwError } from 'rxjs';
import { status as GrpcStatus } from '@grpc/grpc-js';
import {
  classifyOutboxError,
  PermanentOutboxError,
  type OutboundGrpcConnection,
} from '@app/common';
import type { EnqueueNotificationRequest } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { ExperienceCustomerNotificationSender } from '../infrastructure/experience-customer-notifier.adapter';
import {
  CustomerNotificationRelayWorker,
  toCustomerNotice,
} from '../infrastructure/customer-notification-relay.worker';
import {
  customerNotificationOutbox,
  PrismaCustomerNotificationOutboxStore,
  type CustomerNotificationOutboxRow,
} from '../infrastructure/prisma-customer-notification-outbox';
import { PrismaOrderingOrdersDelegate } from '../infrastructure/prisma-ordering-orders.delegate';
import { PrismaOrderingPaymentsDelegate } from '../infrastructure/prisma-ordering-payments.delegate';
import { PrismaOrderingRingItemsDelegate } from '../infrastructure/prisma-ordering-ring-items.delegate';
import {
  cancellationDecisionNotice,
  designDecisionNotice,
  finalQuoteReadyNotice,
  orderCancelledNotice,
  orderPaymentExpiredNotice,
  paymentSucceededNotice,
  refundPaidNotice,
  type CustomerNotice,
} from './customer-notifier.port';
import type { OperationsClaimAccess } from './operations-claim-access.port';

// Plan commerce-notification-outbox: Commerce records inbox-only customer notices in
// ordering.notification_outbox inside the transaction of the state transition; a relay forwards
// them to Experience EnqueueNotification with retry. Content and event ids are unchanged.

const ORDER_ID = randomUUID();
const OWNER_ID = randomUUID();

interface OutboxInsert {
  event_id: string;
  notification_type: string;
  subject_kind: string;
  subject_id: string;
  variables: Record<string, string>;
}

/**
 * Fake database with transaction semantics for the outbox table only: rows inserted by a
 * transaction are kept when it commits and dropped when it throws or its commit fails.
 */
function fakeDatabase(
  model: (tx: Record<string, unknown>) => Record<string, unknown>,
) {
  const committed = new Map<string, OutboxInsert>();
  let failCommit = false;
  const prisma = {
    $transaction: async <T>(work: (tx: unknown) => Promise<T>) => {
      const staged: OutboxInsert[] = [];
      const tx = model({
        notification_outbox: {
          createMany: (args: {
            data: OutboxInsert[];
            skipDuplicates?: boolean;
          }) => {
            expect(args.skipDuplicates).toBe(true);
            for (const row of args.data) {
              const known =
                committed.has(row.event_id) ||
                staged.some((s) => s.event_id === row.event_id);
              if (!known) staged.push(row);
            }
            return Promise.resolve({ count: args.data.length });
          },
        },
      });
      const result = await work(tx);
      if (failCommit) throw new Error('commit failed');
      for (const row of staged) committed.set(row.event_id, row);
      return result;
    },
  };
  return {
    prisma: prisma as unknown as PrismaService,
    rows: () => [...committed.values()],
    failCommits: () => (failCommit = true),
  };
}

describe('customer notices (content unchanged)', () => {
  it('builds the same type, event id, subject and variables as before', () => {
    const versionId = randomUUID();
    const submittedAt = new Date('2026-12-01T00:00:00Z');
    const requestId = randomUUID();
    expect(
      paymentSucceededNotice({ id: 'pay-1', paymentStage: 'DEPOSIT_P1' }),
    ).toEqual({
      type: 'PAYMENT_SUCCEEDED',
      eventId: 'PAYMENT_SUCCEEDED:pay-1',
      subject: { kind: 'PAYMENT_TRANSACTION', transactionId: 'pay-1' },
      variables: { paymentLabel: 'đặt cọc' },
    });
    expect(orderPaymentExpiredNotice(ORDER_ID)).toEqual({
      type: 'ORDER_PAYMENT_EXPIRED',
      eventId: `ORDER_PAYMENT_EXPIRED:${ORDER_ID}`,
      subject: { kind: 'ORDER', orderId: ORDER_ID },
    });
    expect(orderCancelledNotice({ id: ORDER_ID, status: 'CANCELLED' })).toEqual(
      {
        type: 'ORDER_CANCELLED',
        eventId: `ORDER_CANCELLED:${ORDER_ID}`,
        subject: { kind: 'ORDER', orderId: ORDER_ID },
      },
    );
    expect(
      cancellationDecisionNotice(ORDER_ID, { requestId, status: 'REJECTED' }),
    ).toEqual({
      type: 'ORDER_CANCELLATION_REJECTED',
      eventId: `ORDER_CANCELLATION_REJECTED:${requestId}`,
      subject: { kind: 'ORDER', orderId: ORDER_ID },
    });
    for (const status of ['CANCELLED', 'REFUND_PENDING']) {
      expect(
        cancellationDecisionNotice(ORDER_ID, { requestId, status }),
      ).toEqual({
        type: 'ORDER_CANCELLATION_APPROVED',
        eventId: `ORDER_CANCELLATION_APPROVED:${requestId}`,
        subject: { kind: 'ORDER', orderId: ORDER_ID },
      });
    }
    expect(
      refundPaidNotice({
        refundTransactionId: 'r-1',
        refundStatus: 'SUCCEEDED',
      }),
    ).toEqual({
      type: 'REFUND_PAID',
      eventId: 'REFUND_PAID:r-1',
      subject: { kind: 'PAYMENT_TRANSACTION', transactionId: 'r-1' },
    });
    expect(
      designDecisionNotice(ORDER_ID, {
        ringItemVersionId: versionId,
        status: 'CHANGES_REQUESTED',
        submittedAt,
      }),
    ).toEqual({
      type: 'DESIGN_CHANGES_REQUESTED',
      eventId: `DESIGN_CHANGES_REQUESTED:${versionId}:${submittedAt.getTime()}`,
      subject: { kind: 'ORDER', orderId: ORDER_ID },
    });
    expect(
      designDecisionNotice(ORDER_ID, {
        ringItemVersionId: versionId,
        status: 'MANAGER_APPROVED',
      }),
    ).toMatchObject({ eventId: `DESIGN_APPROVED:${versionId}:0` });
    expect(finalQuoteReadyNotice(ORDER_ID, 'q-1')).toEqual({
      type: 'FINAL_QUOTE_READY',
      eventId: 'FINAL_QUOTE_READY:q-1',
      subject: { kind: 'ORDER', orderId: ORDER_ID },
    });
  });

  it('produces no notice for states that never notified', () => {
    expect(
      orderCancelledNotice({ id: ORDER_ID, status: 'AWAITING_P1' }),
    ).toBeUndefined();
    expect(
      cancellationDecisionNotice(ORDER_ID, {
        requestId: 'r',
        status: 'PROCESSING',
      }),
    ).toBeUndefined();
    expect(
      designDecisionNotice(ORDER_ID, {
        ringItemVersionId: 'v',
        status: 'IN_REVIEW',
      }),
    ).toBeUndefined();
    expect(
      refundPaidNotice({ refundTransactionId: 'r', refundStatus: 'PENDING' }),
    ).toBeUndefined();
  });
});

describe('customerNotificationOutbox (transaction-bound notifier)', () => {
  it('inserts one row per notice with ON CONFLICT DO NOTHING and skips undefined', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      notification_outbox: { createMany },
    } as unknown as Prisma.TransactionClient;
    await customerNotificationOutbox(tx).notify(
      undefined,
      paymentSucceededNotice({ id: 'pay-1', paymentStage: 'FINAL_P3' }),
    );
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          event_id: 'PAYMENT_SUCCEEDED:pay-1',
          notification_type: 'PAYMENT_SUCCEEDED',
          subject_kind: 'PAYMENT_TRANSACTION',
          subject_id: 'pay-1',
          variables: { paymentLabel: 'phần còn lại' },
        },
      ],
      skipDuplicates: true,
    });
    createMany.mockClear();
    await customerNotificationOutbox(tx).notify(undefined);
    expect(createMany).not.toHaveBeenCalled();
  });
});

describe('outbox rows are written in the transition transaction', () => {
  const versionId = randomUUID();
  const ringItemId = randomUUID();
  const submittedAt = new Date('2026-12-01T00:00:00Z');

  function ringReviewDatabase() {
    const version = {
      status: 'IN_REVIEW',
      parent_version_id: null,
      submitted_at: submittedAt,
    };
    const db = fakeDatabase((tx) => ({
      ...tx,
      $queryRaw: (strings: TemplateStringsArray) =>
        Promise.resolve(
          strings.join('?').includes('ordering.orders')
            ? [{ status: 'DESIGN_IN_PROGRESS' }]
            : [{ current_version_id: versionId }],
        ),
      ring_item_versions: {
        findFirst: () => Promise.resolve({ ...version }),
        updateMany: (args: { data: { status: string } }) => {
          version.status = args.data.status;
          return Promise.resolve({ count: 1 });
        },
      },
    }));
    const delegate = new PrismaOrderingRingItemsDelegate(db.prisma);
    const requestChanges = () =>
      delegate.applyRingItemReviewTransition({
        orderId: ORDER_ID,
        ringItemId,
        ringItemVersionId: versionId,
        from: ['SUBMITTED', 'IN_REVIEW'],
        to: 'CHANGES_REQUESTED',
      });
    return { db, version, requestChanges };
  }

  it('committed transition: exactly one row; a replay of the same decision adds none', async () => {
    const { db, requestChanges } = ringReviewDatabase();
    await requestChanges();
    await requestChanges(); // replay: same event id, ON CONFLICT DO NOTHING
    expect(db.rows()).toEqual([
      {
        event_id: `DESIGN_CHANGES_REQUESTED:${versionId}:${submittedAt.getTime()}`,
        notification_type: 'DESIGN_CHANGES_REQUESTED',
        subject_kind: 'ORDER',
        subject_id: ORDER_ID,
        variables: {},
      },
    ]);
  });

  it('rolled-back transition (commit fails): no row', async () => {
    const { db, requestChanges } = ringReviewDatabase();
    db.failCommits();
    await expect(requestChanges()).rejects.toThrow('commit failed');
    expect(db.rows()).toEqual([]);
  });

  it('refused transition (conflict): no row', async () => {
    const { db, version, requestChanges } = ringReviewDatabase();
    version.status = 'DRAFT';
    await expect(requestChanges()).rejects.toThrow();
    expect(db.rows()).toEqual([]);
  });

  function ordersDatabase(status: string, openPayment = false) {
    const order = { id: ORDER_ID, status, order_no: 'MEM-001' };
    const db = fakeDatabase((tx) => ({
      ...tx,
      $queryRaw: () => Promise.resolve([{ id: ORDER_ID }]),
      orders: {
        findUnique: () => Promise.resolve({ status: order.status }),
        update: (args: { data: { status: string } }) => {
          order.status = args.data.status;
          return Promise.resolve({
            ...order,
            updated_at: new Date(),
            cancelled_at: null,
            cancellation_reason: null,
          });
        },
      },
      payment_transactions: {
        findFirst: () => Promise.resolve(openPayment ? { id: 'p' } : null),
      },
      ring_items: { findMany: () => Promise.resolve([]) },
    }));
    return { db, delegate: new PrismaOrderingOrdersDelegate(db.prisma) };
  }

  it('ORDER_CANCELLED: one row for the customer cancel; none when the cancel is refused', async () => {
    const { db, delegate } = ordersDatabase('AWAITING_P1');
    await delegate.cancelOrder(ORDER_ID, 'x');
    expect(db.rows().map((row) => row.event_id)).toEqual([
      `ORDER_CANCELLED:${ORDER_ID}`,
    ]);

    const refused = ordersDatabase('AWAITING_P1', true);
    await expect(refused.delegate.cancelOrder(ORDER_ID)).rejects.toThrow();
    expect(refused.db.rows()).toEqual([]);
  });

  it('ORDER_CANCELLED only when the admin status change is a cancel', async () => {
    const cancel = ordersDatabase('PENDING_FINAL_QUOTE');
    await cancel.delegate.updateOrderStatus({
      orderId: ORDER_ID,
      targetStatus: 'CANCELLED',
    });
    expect(cancel.db.rows().map((row) => row.event_id)).toEqual([
      `ORDER_CANCELLED:${ORDER_ID}`,
    ]);

    const other = ordersDatabase('MANUFACTURING');
    await other.delegate.updateOrderStatus({
      orderId: ORDER_ID,
      targetStatus: 'READY_FOR_DELIVERY',
    });
    expect(other.db.rows()).toEqual([]);
  });

  function paymentDatabase(updatedCount: () => number) {
    const payment = {
      id: 'pay-1',
      order_id: null,
      claim_id: 'claim-1',
      quote_id: null,
      payment_stage: 'REDELIVERY_FEE',
      transaction_type: 'PAYMENT',
      amount: new Prisma.Decimal(100),
      currency: 'VND',
      status: 'PENDING',
      provider: 'PAYOS',
      payment_method: 'PAYOS',
      provider_transaction_id: null,
      metadata_json: null,
      requested_at: new Date(),
      quotes: null,
      orders: null,
    };
    const db = fakeDatabase((tx) => ({
      ...tx,
      payment_transactions: {
        findUnique: () => Promise.resolve(payment),
        findUniqueOrThrow: () => Promise.resolve(payment),
        updateMany: () => Promise.resolve({ count: updatedCount() }),
      },
      $executeRaw: () => Promise.resolve(1),
    }));
    const delegate = new PrismaOrderingPaymentsDelegate(db.prisma);
    const mark = () =>
      delegate.markPaymentTransactionSucceeded({
        transactionId: 'pay-1',
        completedAt: new Date(),
      });
    return { db, mark };
  }

  it('PAYMENT_SUCCEEDED: one row for the first move into SUCCEEDED, none for a webhook replay', async () => {
    let count = 1;
    const { db, mark } = paymentDatabase(() => count);
    await expect(mark()).resolves.toMatchObject({ applied: true });
    count = 0;
    await expect(mark()).resolves.toMatchObject({ applied: false });
    expect(db.rows()).toEqual([
      {
        event_id: 'PAYMENT_SUCCEEDED:pay-1',
        notification_type: 'PAYMENT_SUCCEEDED',
        subject_kind: 'PAYMENT_TRANSACTION',
        subject_id: 'pay-1',
        variables: { paymentLabel: 'phí giao lại' },
      },
    ]);
  });

  it('PAYMENT_SUCCEEDED rolled back with its transaction: no row', async () => {
    const { db, mark } = paymentDatabase(() => 1);
    db.failCommits();
    await expect(mark()).rejects.toThrow('commit failed');
    expect(db.rows()).toEqual([]);
  });
});

function fakeConnection(
  enqueue: jest.Mock,
  configured = true,
): OutboundGrpcConnection {
  return {
    isConfigured: configured,
    metadata: () => ({}),
    service: () => ({ enqueueNotification: enqueue }),
  } as unknown as OutboundGrpcConnection;
}

/** The row the relay reads back for a notice written by customerNotificationOutbox. */
async function storedRow(
  notice: CustomerNotice,
): Promise<CustomerNotificationOutboxRow> {
  let insert: OutboxInsert | undefined;
  const tx = {
    notification_outbox: {
      createMany: (args: { data: OutboxInsert[] }) => {
        insert = args.data[0];
        return Promise.resolve({ count: 1 });
      },
    },
  } as unknown as Prisma.TransactionClient;
  await customerNotificationOutbox(tx).notify(notice);
  if (!insert) throw new Error('no row');
  return {
    id: randomUUID(),
    attempts: 0,
    eventId: insert.event_id,
    notificationType: insert.notification_type,
    subjectKind: insert.subject_kind,
    subjectId: insert.subject_id,
    variables: insert.variables,
  };
}

describe('relay sender (ExperienceCustomerNotificationSender)', () => {
  const prisma = {
    orders: { findUnique: jest.fn() },
    payment_transactions: { findUnique: jest.fn() },
  };
  const claims = { getExecutionContext: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.orders.findUnique.mockResolvedValue({
      order_no: 'MEM-001',
      owner_customer_identity_id: OWNER_ID,
    });
  });

  function sender(enqueue: jest.Mock, configured = true) {
    return new ExperienceCustomerNotificationSender(
      fakeConnection(enqueue, configured),
      prisma as unknown as PrismaService,
      claims as unknown as OperationsClaimAccess,
    );
  }

  it('sends the same inbox-only request as before from the stored row (no email)', async () => {
    const enqueue = jest.fn(() =>
      of({ notificationId: randomUUID(), status: 'SKIPPED', created: true }),
    );
    const row = await storedRow(finalQuoteReadyNotice(ORDER_ID, 'q-1'));
    await sender(enqueue).send(toCustomerNotice(row));
    const request = (enqueue.mock.calls[0] as unknown[])[0];
    expect(request).toEqual({
      dedupeKey: 'FINAL_QUOTE_READY:q-1',
      notificationType: 'FINAL_QUOTE_READY',
      recipientCustomerIdentityId: OWNER_ID,
      referenceType: 'ORDER',
      referenceId: ORDER_ID,
      variables: { orderCode: 'MEM-001', actionPath: `/orders/${ORDER_ID}` },
    } satisfies EnqueueNotificationRequest);
    expect(request).not.toHaveProperty('recipientEmail');
  });

  it('resolves a claim payment to the claim owner from Operations when sending', async () => {
    const claimId = randomUUID();
    prisma.payment_transactions.findUnique.mockResolvedValue({
      order_id: null,
      claim_id: claimId,
    });
    const claimOwner = randomUUID();
    claims.getExecutionContext.mockResolvedValue({
      claimId,
      orderId: ORDER_ID,
      ownerIdentityId: claimOwner,
    });
    const enqueue = jest.fn(() => of({}));
    const row = await storedRow(
      paymentSucceededNotice({ id: 't-1', paymentStage: 'SERVICE_FEE' }),
    );
    await sender(enqueue).send(toCustomerNotice(row));
    expect((enqueue.mock.calls[0] as unknown[])[0]).toEqual({
      dedupeKey: 'PAYMENT_SUCCEEDED:t-1',
      notificationType: 'PAYMENT_SUCCEEDED',
      recipientCustomerIdentityId: claimOwner,
      referenceType: 'CLAIM',
      referenceId: claimId,
      variables: {
        orderCode: 'MEM-001',
        paymentLabel: 'phí dịch vụ hậu mãi',
        actionPath: `/claims/${claimId}`,
      },
    });
  });

  it('recipient not found is permanent; Experience UNAVAILABLE is transient', async () => {
    prisma.orders.findUnique.mockResolvedValue(null);
    const enqueue = jest.fn(() => of({}));
    const missing = await sender(enqueue)
      .send(orderPaymentExpiredNotice(ORDER_ID))
      .catch((error: unknown) => error);
    expect(missing).toBeInstanceOf(PermanentOutboxError);
    expect(classifyOutboxError(missing)).toBe('PERMANENT');
    expect(enqueue).not.toHaveBeenCalled();

    prisma.orders.findUnique.mockResolvedValue({
      order_no: 'MEM-001',
      owner_customer_identity_id: OWNER_ID,
    });
    const down = jest.fn(() =>
      throwError(() =>
        Object.assign(new Error('down'), { code: GrpcStatus.UNAVAILABLE }),
      ),
    );
    const failure = await sender(down)
      .send(orderPaymentExpiredNotice(ORDER_ID))
      .catch((caught: unknown) => caught);
    expect(classifyOutboxError(failure)).toBe('TRANSIENT');
  });

  it('a malformed stored row can never be sent', async () => {
    const row = await storedRow(orderPaymentExpiredNotice(ORDER_ID));
    expect(() =>
      toCustomerNotice({ ...row, notificationType: 'SOMETHING_ELSE' }),
    ).toThrow(PermanentOutboxError);
    expect(() => toCustomerNotice({ ...row, subjectKind: 'CLAIM' })).toThrow(
      PermanentOutboxError,
    );
    expect(() => toCustomerNotice({ ...row, variables: { n: 1 } })).toThrow(
      PermanentOutboxError,
    );
  });
});

describe('PrismaCustomerNotificationOutboxStore', () => {
  it('claims due PENDING rows with FOR UPDATE SKIP LOCKED and a lease', async () => {
    let sql = '';
    let values: unknown[] = [];
    const prisma = {
      $queryRaw: jest.fn(
        (strings: TemplateStringsArray, ...args: unknown[]) => {
          sql = strings.join('?').replace(/\s+/g, ' ');
          values = args;
          return Promise.resolve([
            {
              id: 'o-1',
              event_id: 'E',
              notification_type: 'ORDER_CANCELLED',
              subject_kind: 'ORDER',
              subject_id: ORDER_ID,
              variables: {},
              attempts: 2,
            },
          ]);
        },
      ),
    };
    const rows = await new PrismaCustomerNotificationOutboxStore(
      prisma as unknown as PrismaService,
    ).claimDue(20, 300_000);
    expect(sql).toContain(
      "WHERE status = 'PENDING' AND next_attempt_at <= now()",
    );
    expect(sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(sql).toContain(
      "SET next_attempt_at = now() + (?::int * interval '1 millisecond')",
    );
    expect(values).toEqual([20, 300_000]);
    expect(rows).toEqual([
      {
        id: 'o-1',
        eventId: 'E',
        notificationType: 'ORDER_CANCELLED',
        subjectKind: 'ORDER',
        subjectId: ORDER_ID,
        variables: {},
        attempts: 2,
      },
    ]);
  });

  it('settles only PENDING rows and purges only SENT rows sent before the cut-off', async () => {
    const outbox = {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
    };
    const store = new PrismaCustomerNotificationOutboxStore({
      notification_outbox: outbox,
    } as unknown as PrismaService);
    const row = await storedRow(orderPaymentExpiredNotice(ORDER_ID));
    const at = new Date();
    await store.markSent(row, at);
    await store.markRetry(row, { attempts: 1, nextAttemptAt: at, error: 'x' });
    await store.markFailed(row, { attempts: 10, error: 'y' });
    expect(
      outbox.updateMany.mock.calls.map(([args]) => args as unknown),
    ).toEqual([
      {
        where: { id: row.id, status: 'PENDING' },
        data: { status: 'SENT', sent_at: at, last_error: null },
      },
      {
        where: { id: row.id, status: 'PENDING' },
        data: { attempts: 1, next_attempt_at: at, last_error: 'x' },
      },
      {
        where: { id: row.id, status: 'PENDING' },
        data: { status: 'FAILED', attempts: 10, last_error: 'y' },
      },
    ]);
    await expect(store.purgeSentBefore(at)).resolves.toBe(3);
    expect(outbox.deleteMany).toHaveBeenCalledWith({
      where: { status: 'SENT', sent_at: { lt: at } },
    });
  });
});

describe('CustomerNotificationRelayWorker', () => {
  it('Experience not configured: claims nothing, rows stay PENDING', async () => {
    const store = { claimDue: jest.fn() };
    const worker = new CustomerNotificationRelayWorker(
      store as unknown as PrismaCustomerNotificationOutboxStore,
      { configured: false } as unknown as ExperienceCustomerNotificationSender,
    );
    await expect(worker.relay.runOnce()).resolves.toBe(0);
    expect(store.claimDue).not.toHaveBeenCalled();
  });

  it('sends a claimed row to Experience and marks it SENT', async () => {
    const row = await storedRow(orderPaymentExpiredNotice(ORDER_ID));
    const store = {
      claimDue: jest.fn().mockResolvedValue([row]),
      markSent: jest.fn().mockResolvedValue(undefined),
    };
    const send = jest.fn().mockResolvedValue(undefined);
    const worker = new CustomerNotificationRelayWorker(
      store as unknown as PrismaCustomerNotificationOutboxStore,
      {
        configured: true,
        send,
      } as unknown as ExperienceCustomerNotificationSender,
    );
    await worker.relay.runOnce();
    expect(send).toHaveBeenCalledWith({
      ...orderPaymentExpiredNotice(ORDER_ID),
      variables: {},
    });
    expect(store.markSent).toHaveBeenCalledWith(row, expect.any(Date));
  });
});
