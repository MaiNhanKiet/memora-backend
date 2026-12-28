import { Injectable } from '@nestjs/common';
import type { ErrorReason } from '@app/common';
import {
  Prisma,
  type orders,
  type payments,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  recordAudit,
  recordAuditOnce,
} from '../../../shared/audit-trail/record-audit';
import {
  neededStock,
  stockIssues,
} from '../../../shared/cart-rings/stock-issues';
import { lockDesigns } from '../../../shared/ring-designs/lock-design';
import { availableStock } from '../../../shared/stock-levels/available-stock';
import {
  lockStock,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import { newRequestCode } from '../../shared/domain/order-codes';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import { readSnapshot } from '../../shared/infrastructure/stored-order-json';
import type {
  CancelledOrder,
  DepositRepository,
  NoticedOrder,
  Receipt,
  ReceivedMoney,
} from '../application/deposit.repository';

type Transaction = Prisma.TransactionClient;

const ORDERED = 'Thiết kế đã được đặt hàng';

@Injectable()
export class PrismaDepositRepository implements DepositRepository {
  constructor(private readonly prisma: PrismaService) {}

  async receive(money: ReceivedMoney, now: Date): Promise<Receipt> {
    const requestCode = BigInt(money.requestCode);
    // The order of a payment never changes, so it can be read before the lock.
    const found = await this.prisma.payments.findFirst({
      where: { request_code: requestCode, payment_type: 'DEPOSIT' },
      select: { id: true, order_id: true },
    });
    if (!found) return { kind: 'UNKNOWN' };
    return this.prisma.$transaction(async (tx): Promise<Receipt> => {
      const { order, payments } = await lockOrder(tx, found.order_id);
      const deposit = payments.find(({ id }) => id === found.id);
      if (!deposit) return { kind: 'UNKNOWN' };
      // Too late for the order, so any amount only has to go back.
      if (
        deposit.amount_vnd !== money.amountVnd &&
        deposit.status !== 'EXPIRED'
      ) {
        return refuseAmount(tx, order, deposit, money);
      }
      if (deposit.status === 'SUCCEEDED') return { kind: 'REPEATED' };
      await takeMoney(tx, deposit, money, now);
      const isInTime =
        deposit.status === 'PENDING' && order.status === 'PENDING_DEPOSIT';
      if (!isInTime) return keepForRefund(tx, order, deposit, money, now);
      return startOrder(tx, order, deposit, now);
    });
  }

  cancelUnpaid({
    orderId,
    reason,
    actorUserId,
    received,
    now,
  }: Parameters<DepositRepository['cancelUnpaid']>[0]): Promise<
    CancelledOrder | undefined
  > {
    return this.prisma.$transaction(async (tx) => {
      const { order, payments } = await lockOrder(tx, orderId);
      const deposit = payments.find(
        ({ payment_type, status }) =>
          payment_type === 'DEPOSIT' && status === 'PENDING',
      );
      if (order.status !== 'PENDING_DEPOSIT' || !deposit) return undefined;
      const status = received ? 'REFUND_PENDING' : 'CANCELLED';
      if (received) await takeMoney(tx, deposit, received, now);
      else {
        await tx.payments.update({
          where: { id: deposit.id },
          data: { status: 'EXPIRED' },
        });
      }
      await tx.orders.update({
        where: { id: orderId },
        data: { status, cancel_reason: reason, updated_at: now },
      });
      const designIds = await orderedDesignIds(tx, orderId);
      await lockDesigns(tx, order.customer_id, designIds);
      await tx.ring_designs.updateMany({
        where: {
          id: { in: designIds },
          customer_id: order.customer_id,
          status: 'ORDERED',
        },
        data: { status: 'IN_CART', updated_at: now },
      });
      const engravings = { ring_items: { order_id: orderId } };
      const files = await tx.ring_engravings.findMany({
        where: { ...engravings, artwork_asset_id: { not: null } },
        select: { artwork_asset_id: true },
      });
      // They may say something personal, and nobody will engrave them any more.
      await tx.ring_engravings.deleteMany({ where: engravings });
      await recordAudit(tx, {
        actorUserId,
        action: actorUserId ? 'ORDER_CANCELLED' : 'ORDER_DEPOSIT_EXPIRED',
        entityType: 'orders',
        entityId: orderId,
        changes: {
          status: [order.status, status],
          cancel_reason: [null, reason],
          ...(received && { deposit_vnd: amountsOf(deposit, received) }),
        },
      });
      return {
        order: await noticedOrder(tx, order),
        artworkAssetIds: [
          ...new Set(files.flatMap((file) => file.artwork_asset_id ?? [])),
        ],
      };
    });
  }

  async listExpired(now: Date, limit: number) {
    const rows = await this.prisma.payments.findMany({
      where: {
        payment_type: 'DEPOSIT',
        status: 'PENDING',
        expires_at: { lt: now },
      },
      orderBy: [{ expires_at: 'asc' }, { id: 'asc' }],
      take: limit,
    });
    return rows.map((row) => ({
      paymentId: row.id,
      orderId: row.order_id,
      requestCode: String(row.request_code),
    }));
  }

  async shortages(orderId: string): Promise<ErrorReason[]> {
    const parts = await this.prisma.ring_item_components.findMany({
      where: { ring_items: { order_id: orderId } },
      include: {
        ring_items: { select: { item_no: true } },
        gemstones: { select: { name: true } },
      },
      orderBy: { id: 'asc' },
    });
    const rings = new Map<
      number,
      { blankId?: string; stones: { gemstoneId: string; quantity: number }[] }
    >();
    const names = new Map<string, { name: string }>();
    for (const part of parts) {
      const itemNo = part.ring_items.item_no;
      const ring = rings.get(itemNo) ?? { stones: [] };
      rings.set(itemNo, ring);
      if (part.ring_variant_id) ring.blankId = part.ring_variant_id;
      if (part.gemstone_id && part.gemstones) {
        const { gemstone_id: gemstoneId, quantity } = part;
        ring.stones.push({ gemstoneId, quantity });
        names.set(gemstoneId, part.gemstones);
      }
    }
    const uses = [...rings].map(([itemNo, ring]) => ({
      itemNo,
      ...ring,
      quantity: 1,
    }));
    const stock = await availableStock(this.prisma, {
      variantIds: uses.flatMap(({ blankId }) => blankId ?? []),
      gemstoneIds: [...names.keys()],
    });
    const needed = neededStock(uses);
    return uses.flatMap((use) =>
      stockIssues(use, { stock, gemstones: names }, needed).map((issue) => ({
        ...issue,
        field: `rings[${use.itemNo - 1}].${issue.field}`,
      })),
    );
  }

  async renewRequestCode(
    paymentId: string,
    requestCode: string,
    now: Date,
  ): Promise<string | undefined> {
    const next = newRequestCode(now);
    const { count } = await this.prisma.payments.updateMany({
      where: {
        id: paymentId,
        status: 'PENDING',
        request_code: BigInt(requestCode),
      },
      data: { request_code: BigInt(next) },
    });
    return count > 0 ? next : undefined;
  }
}

/** PENDING_DEPOSIT to PROCESSING, with everything the deposit locks. */
async function startOrder(
  tx: Transaction,
  order: orders,
  deposit: payments,
  now: Date,
): Promise<Receipt> {
  await tx.orders.update({
    where: { id: order.id },
    data: { status: 'PROCESSING', updated_at: now },
  });
  await tx.ring_engravings.updateMany({
    where: { ring_items: { order_id: order.id }, status: 'WAITING_CONFIRM' },
    data: { status: 'CONFIRMED', confirmed_at: now, updated_at: now },
  });
  await recordAudit(tx, {
    action: 'ORDER_DEPOSIT_PAID',
    entityType: 'orders',
    entityId: order.id,
    changes: {
      status: [order.status, 'PROCESSING'],
      deposit_vnd: [null, Number(deposit.amount_vnd)],
    },
  });
  const designIds = await orderedDesignIds(tx, order.id);
  await lockDesigns(tx, order.customer_id, designIds);
  await closeQuotes(tx, designIds);
  const rings = await tx.ring_items.findMany({
    where: { order_id: order.id },
    select: { price_vnd: true },
  });
  await lockStock(tx);
  const shortOrders = await serveWaitingRings(tx, now);
  const ringsVnd = rings.reduce((sum, { price_vnd }) => sum + price_vnd, 0n);
  // Only fingerprints: the others were confirmed above.
  const waiting = await tx.ring_engravings.findMany({
    where: {
      ring_items: { order_id: order.id },
      status: { not: 'CONFIRMED' },
    },
    select: { engraving_source_id: true },
  });
  const isPrintMissing = waiting.some((item) => !item.engraving_source_id);
  return {
    kind: 'APPLIED',
    paymentId: deposit.id,
    order: await noticedOrder(tx, order),
    remainingVnd:
      ringsVnd +
      order.delivery_fee_vnd +
      order.extra_fee_vnd -
      deposit.amount_vnd,
    engravingTask: isPrintMissing
      ? 'FINGERPRINT'
      : waiting.length > 0
        ? 'CONFIRM'
        : undefined,
    shortOrders,
  };
}

/** The deposit is what came, so that this can be given back. */
async function takeMoney(
  tx: Transaction,
  deposit: payments,
  { amountVnd, paidAt, transactionCode }: Omit<ReceivedMoney, 'requestCode'>,
  now: Date,
): Promise<void> {
  await tx.payments.update({
    where: { id: deposit.id },
    data: {
      status: 'SUCCEEDED',
      amount_vnd: amountVnd,
      paid_at: paidAt ?? now,
      transaction_code: transactionCode,
    },
  });
}

/** What was asked for and what came. */
function amountsOf(
  deposit: payments,
  { amountVnd }: Pick<ReceivedMoney, 'amountVnd'>,
): [number, number] {
  return [Number(deposit.amount_vnd), Number(amountVnd)];
}

/** The order is over: the money is written down and goes back in the refunds. */
async function keepForRefund(
  tx: Transaction,
  order: orders,
  deposit: payments,
  money: ReceivedMoney,
  now: Date,
): Promise<Receipt> {
  await tx.orders.update({
    where: { id: order.id },
    data: { status: 'REFUND_PENDING', updated_at: now },
  });
  await recordAudit(tx, {
    action: 'ORDER_LATE_DEPOSIT',
    entityType: 'orders',
    entityId: order.id,
    changes: {
      status: [order.status, 'REFUND_PENDING'],
      deposit_vnd: amountsOf(deposit, money),
    },
  });
  return { kind: 'LATE', order: await noticedOrder(tx, order) };
}

/** Written down once, however often PayOS says it. */
async function refuseAmount(
  tx: Transaction,
  order: orders,
  deposit: payments,
  money: ReceivedMoney,
): Promise<Receipt> {
  await recordAuditOnce(tx, {
    action: 'ORDER_OTHER_AMOUNT_RECEIVED',
    entityType: 'orders',
    entityId: order.id,
    changes: { deposit_vnd: amountsOf(deposit, money) },
  });
  return { kind: 'OTHER_AMOUNT', order: await noticedOrder(tx, order) };
}

/** Nothing about an ordered design is for sale any more. Its accepted quote stays: it is the price. */
async function closeQuotes(
  tx: Transaction,
  designIds: readonly string[],
): Promise<void> {
  const requests = { ring_design_id: { in: [...designIds] } };
  const quoted = await tx.quotes.findMany({
    where: { quote_requests: requests },
    select: { quote_request_id: true },
  });
  await tx.quote_requests.updateMany({
    where: {
      ...requests,
      status: { in: ['PENDING', 'APPROVED'] },
      id: { notIn: quoted.map(({ quote_request_id }) => quote_request_id) },
    },
    data: { status: 'CANCELLED' },
  });
  await tx.quotes.updateMany({
    where: { quote_requests: requests, status: 'SENT' },
    data: { status: 'CANCELLED', reason: ORDERED },
  });
}

async function orderedDesignIds(
  tx: Transaction,
  orderId: string,
): Promise<string[]> {
  const rings = await tx.ring_items.findMany({
    where: { order_id: orderId },
    select: { design_snapshot: true },
  });
  return [
    ...new Set(
      rings.map((ring) => readSnapshot(ring.design_snapshot).designId),
    ),
  ];
}

async function noticedOrder(
  tx: Transaction,
  order: orders,
): Promise<NoticedOrder> {
  const customer = await tx.users.findUniqueOrThrow({
    where: { id: order.customer_id },
    select: { account_type: true },
  });
  return {
    orderId: order.id,
    orderCode: order.order_code,
    customerId: order.customer_id,
    isGuest: customer.account_type === 'GUEST',
  };
}
