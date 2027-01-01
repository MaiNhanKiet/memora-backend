import { Injectable } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import type {
  orders,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { settleHeldRequest } from '../../../shared/deliveries/delivery-requests';
import { DELIVERY_PLAN_TRANSACTION } from '../../../shared/deliveries/lock-delivery-plan';
import {
  confirmHold,
  endDeliveries,
} from '../../../shared/deliveries/settle-hold';
import { remainingOf } from '../../../shared/orders/remaining';
import type { ReceivedMoney } from '../../shared/application/received-money';
import { deliveryProgress } from '../../shared/domain/delivery-progress';
import { withNewCode } from '../../../shared/with-new-code';
import { newRequestCode } from '../../shared/domain/order-codes';
import type { OpenBalance } from '../../../shared/orders/open-balances.port';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import { deliveriesOf } from '../../shared/infrastructure/stored-deliveries';
import {
  amountChange,
  keepForRefund,
  noticedOrder,
  recordOtherAmount,
  takeMoney,
} from '../../shared/infrastructure/take-money';
import type {
  BalanceReceipt,
  BalanceRepository,
} from '../application/balance.repository';

type Transaction = Prisma.TransactionClient;
type ReceiveOptions = Parameters<BalanceRepository['receive']>[1];

const MINUTE_MS = 60_000;
/** Money that comes now can only go back. */
const OVER: ReadonlySet<string> = new Set([
  'COMPLETED',
  'CANCELLED',
  'REFUND_PENDING',
]);
const OPEN = { payment_type: 'BALANCE', status: 'PENDING' } as const;
const HOLD_ENDED = { delivery_hold: ['HOLD', 'CANCELLED'] };

@Injectable()
export class PrismaBalanceRepository implements BalanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  open({
    orderId,
    actorUserId,
    isStaff,
    minutes,
    now,
  }: Parameters<BalanceRepository['open']>[0]): ReturnType<
    BalanceRepository['open']
  > {
    return withNewCode(() =>
      this.prisma.$transaction(async (tx) => {
        const { order, payments } = await lockOrder(tx, orderId);
        if (order.status !== 'READY_FOR_FULFILLMENT') {
          return { refused: ORDER_REASONS.NOT_READY };
        }
        const remainingVnd = await remainingOf(tx, { order, payments });
        if (remainingVnd <= 0n) return { refused: ORDER_REASONS.ALREADY_PAID };
        const expiresAt =
          order.fulfillment_method === 'DELIVERY'
            ? (await holdOf(tx, orderId))?.hold_expires_at
            : new Date(now.getTime() + minutes * MINUTE_MS);
        const known = payments.find(isOpen);
        if (known) {
          const isCurrent =
            known.amount_vnd === remainingVnd &&
            isAfter(known.expires_at, now) &&
            isAfter(expiresAt, now);
          return isCurrent
            ? { payment: toPay(order, known) }
            : { outdated: toOpenBalance(known) };
        }
        // Nobody pays in less than a minute.
        if (!expiresAt || +expiresAt - +now < MINUTE_MS) {
          return { refused: ORDER_REASONS.DELIVERY_DATE_REQUIRED };
        }
        const balance = await tx.payments.create({
          data: {
            order_id: orderId,
            ...OPEN,
            amount_vnd: remainingVnd,
            request_code: BigInt(newRequestCode(now)),
            expires_at: expiresAt,
            created_by_user_id: isStaff ? actorUserId : undefined,
            created_at: now,
          },
        });
        await recordAudit(tx, {
          actorUserId,
          action: 'ORDER_BALANCE_OPENED',
          entityType: 'orders',
          entityId: orderId,
          changes: { balance_vnd: [null, Number(remainingVnd)] },
        });
        return { payment: toPay(order, balance) };
      }),
    );
  }

  async receive(
    money: ReceivedMoney,
    options: ReceiveOptions,
  ): Promise<BalanceReceipt> {
    // The order of a payment never changes, so it can be read before the lock.
    const found = await this.prisma.payments.findFirst({
      where: {
        request_code: BigInt(money.requestCode),
        payment_type: 'BALANCE',
      },
      select: { id: true, order_id: true },
    });
    if (!found) return { kind: 'UNKNOWN' };
    return this.prisma.$transaction(async (tx): Promise<BalanceReceipt> => {
      const { order, payments } = await lockOrder(tx, found.order_id);
      const balance = payments.find(({ id }) => id === found.id);
      if (!balance) return { kind: 'UNKNOWN' };
      const isOther = balance.amount_vnd !== money.amountVnd;
      const isPaid = balance.status === 'SUCCEEDED';
      // The QR may still get the rest.
      const isPart =
        isOther && balance.status === 'PENDING' && !options.isFinal;
      if (isPaid || isPart) {
        if (isOther) await recordOtherAmount(tx, balance, money);
        return { kind: isPaid ? 'REPEATED' : 'OTHER_AMOUNT' };
      }
      await takeMoney(tx, balance, money, options.now);
      if (OVER.has(order.status)) {
        await keepForRefund(tx, order, balance, money, options.now);
        return {
          kind: 'LATE',
          paymentId: balance.id,
          order: await noticedOrder(tx, order),
        };
      }
      const paid = {
        ...balance,
        status: 'SUCCEEDED',
        amount_vnd: money.amountVnd,
      };
      return applyMoney(
        tx,
        order,
        balance,
        payments.map((item) => (item === balance ? paid : item)),
        money,
        options,
      );
    }, DELIVERY_PLAN_TRANSACTION);
  }

  async expire(
    { orderId, paymentId, requestCode }: OpenBalance,
    now: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { payments } = await lockOrder(tx, orderId);
      const balance = payments.find(
        (item) =>
          item.id === paymentId &&
          isOpen(item) &&
          // With another code there is a new link that can be paid.
          item.request_code === BigInt(requestCode),
      );
      if (!balance) return;
      await tx.payments.update({
        where: { id: paymentId },
        data: { status: 'EXPIRED' },
      });
      const until = isAfter(balance.expires_at, now) ? balance.expires_at : now;
      const isHoldEnded = await endHold(tx, orderId, until, now);
      await recordAudit(tx, {
        action: 'ORDER_BALANCE_EXPIRED',
        entityType: 'orders',
        entityId: orderId,
        changes: {
          balance_vnd: [Number(balance.amount_vnd), null],
          ...(isHoldEnded && HOLD_ENDED),
        },
      });
    });
  }

  async listExpired(now: Date, limit: number): Promise<OpenBalance[]> {
    const rows = await this.prisma.$queryRaw<
      Pick<payments, 'id' | 'order_id' | 'request_code'>[]
    >`
      SELECT p.id, p.order_id, p.request_code
      FROM ordering.payments p
      WHERE p.payment_type = 'BALANCE' AND p.status = 'PENDING'
        AND (p.expires_at < ${now} OR EXISTS (
          SELECT 1 FROM fulfillment.deliveries d
          WHERE d.order_id = p.order_id AND d.status = 'HOLD'
            AND d.hold_expires_at < ${now}))
      ORDER BY p.expires_at, p.id
      LIMIT ${limit}`;
    return rows.map(toOpenBalance);
  }

  async listUnpaidHolds(now: Date, limit: number): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ order_id: string }[]>`
      SELECT d.order_id
      FROM fulfillment.deliveries d
      WHERE d.status = 'HOLD' AND d.hold_expires_at < ${now}
        AND NOT EXISTS (
          SELECT 1 FROM ordering.payments p
          WHERE p.order_id = d.order_id
            AND p.payment_type = 'BALANCE' AND p.status = 'PENDING')
      ORDER BY d.hold_expires_at, d.id
      LIMIT ${limit}`;
    return rows.map(({ order_id }) => order_id);
  }

  async endUnpaidHold(orderId: string, now: Date): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { payments } = await lockOrder(tx, orderId);
      // A QR was made in this very moment: PayOS has to be asked about it.
      if (payments.some(isOpen)) return;
      if (!(await endHold(tx, orderId, now, now))) return;
      await recordAudit(tx, {
        action: 'ORDER_DELIVERY_HOLD_EXPIRED',
        entityType: 'orders',
        entityId: orderId,
        changes: HOLD_ENDED,
      });
    });
  }
}

/** The balance is paid, in part or in full. In full it books the day that is held. */
async function applyMoney(
  tx: Transaction,
  order: orders,
  balance: payments,
  known: readonly payments[],
  money: ReceivedMoney,
  { cutoffTime, now }: ReceiveOptions,
): Promise<BalanceReceipt> {
  const orderId = order.id;
  const remainingVnd = await remainingOf(tx, { order, payments: known });
  const isPaidInFull = remainingVnd <= 0n;
  // Money of an earlier QR came late: a newer one asks for too much. The sweep closes it at PayOS.
  await tx.payments.updateMany({
    where: { order_id: orderId, ...OPEN },
    data: { expires_at: now },
  });
  const hold = await holdOf(tx, orderId);
  const booked = isPaidInFull
    ? await confirmHold(tx, {
        orderId,
        paidAt: money.paidAt ?? now,
        cutoffTime,
        now,
      })
    : undefined;
  const isHoldEnded = isPaidInFull
    ? hold !== null && !booked
    : await endHold(tx, orderId, now, now);
  await recordAudit(tx, {
    action: 'ORDER_BALANCE_PAID',
    entityType: 'orders',
    entityId: orderId,
    changes: {
      ...(balance.amount_vnd === money.amountVnd
        ? { balance_vnd: [null, Number(money.amountVnd)] }
        : amountChange(balance, money)),
      remaining_vnd: [null, Number(remainingVnd)],
      ...(booked && { delivery_hold: ['HOLD', 'BOOKED'] }),
      ...(isHoldEnded && HOLD_ENDED),
    },
  });
  const { isUnderWay } = deliveryProgress(await deliveriesOf(tx, orderId));
  return {
    kind: 'APPLIED',
    paymentId: balance.id,
    order: await noticedOrder(tx, order),
    remainingVnd,
    booked,
    needsDate:
      isPaidInFull &&
      order.status === 'READY_FOR_FULFILLMENT' &&
      order.fulfillment_method === 'DELIVERY' &&
      !isUnderWay,
  };
}

function holdOf(tx: Transaction, orderId: string) {
  return tx.deliveries.findFirst({
    where: { order_id: orderId, status: 'HOLD' },
  });
}

/** Ends a hold whose time is over at `until`. False: there is none. */
async function endHold(
  tx: Transaction,
  orderId: string,
  until: Date,
  now: Date,
): Promise<boolean> {
  const hold = await holdOf(tx, orderId);
  if (!hold || isAfter(hold.hold_expires_at, until)) return false;
  await endDeliveries(tx, { orderId, statuses: ['HOLD'], now });
  await settleHeldRequest(tx, {
    orderId,
    deliveryId: hold.id,
    isBooked: false,
    now,
  });
  return true;
}

function isOpen({ payment_type, status }: payments): boolean {
  return payment_type === OPEN.payment_type && status === OPEN.status;
}

function isAfter(moment: Date | null | undefined, other: Date): moment is Date {
  return moment !== null && moment !== undefined && moment > other;
}

function toPay(order: orders, row: payments) {
  return {
    type: 'BALANCE' as const,
    paymentId: row.id,
    orderCode: order.order_code,
    // A balance is only made with both.
    requestCode: String(row.request_code),
    expiresAt: row.expires_at as Date,
    amountVnd: row.amount_vnd,
  };
}

function toOpenBalance({
  id,
  order_id,
  request_code,
}: Pick<payments, 'id' | 'order_id' | 'request_code'>): OpenBalance {
  return {
    orderId: order_id,
    paymentId: id,
    requestCode: String(request_code),
  };
}
