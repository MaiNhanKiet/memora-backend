import { Injectable } from '@nestjs/common';
import type { ErrorReason } from '@app/common';
import {
  Prisma,
  type orders,
  type payments,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  neededStock,
  stockIssues,
} from '../../../shared/cart-rings/stock-issues';
import { remainingOf } from '../../../shared/orders/remaining';
import type { OrderedDesign } from '../../../shared/orders/design-snapshot';
import { lockDesigns } from '../../../shared/ring-designs/lock-design';
import { releaseAcceptedQuote } from '../../../shared/ring-designs/quote-rows';
import { availableStock } from '../../../shared/stock-levels/available-stock';
import {
  lockStock,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import type { ReceivedMoney } from '../../shared/application/received-money';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import { readSnapshot } from '../../shared/infrastructure/stored-order-json';
import {
  amountChange,
  keepForRefund,
  noticedOrder,
  recordOtherAmount,
  takeMoney,
} from '../../shared/infrastructure/take-money';
import type {
  CancelledOrder,
  DepositRepository,
  Receipt,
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
        await recordOtherAmount(tx, deposit, money);
        return { kind: 'OTHER_AMOUNT', order: await noticedOrder(tx, order) };
      }
      if (deposit.status === 'SUCCEEDED') return { kind: 'REPEATED' };
      await takeMoney(tx, deposit, money, now);
      const isInTime =
        deposit.status === 'PENDING' && order.status === 'PENDING_DEPOSIT';
      if (!isInTime) {
        await keepForRefund(tx, order, deposit, money, now);
        return { kind: 'LATE', order: await noticedOrder(tx, order) };
      }
      return startOrder(tx, order, deposit, payments, now);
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
      await giveDesignsBack(tx, order, now);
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
          ...(received && amountChange(deposit, received)),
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
}

/** To where they were before the order: the cart, or the designs of the customer. */
async function giveDesignsBack(
  tx: Transaction,
  order: orders,
  now: Date,
): Promise<void> {
  const ordered = await orderedDesigns(tx, order.id);
  const designs = await lockDesigns(
    tx,
    order.customer_id,
    ordered.map(({ designId }) => designId),
  );
  for (const { id, status, design_type } of designs) {
    if (status !== 'ORDERED') continue;
    const { boughtNow } = ordered.find(({ designId }) => designId === id) ?? {};
    if (boughtNow === 'RING') {
      await tx.ring_designs.delete({ where: { id } });
      continue;
    }
    if (boughtNow && design_type === 'CUSTOM') {
      await releaseAcceptedQuote(tx, id, now);
    }
    await tx.ring_designs.update({
      where: { id },
      data: { status: boughtNow ? 'DRAFT' : 'IN_CART', updated_at: now },
    });
  }
}

/** PENDING_DEPOSIT to PROCESSING, with everything the deposit locks. */
async function startOrder(
  tx: Transaction,
  order: orders,
  deposit: payments,
  known: readonly payments[],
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
  const ordered = await orderedDesigns(tx, order.id);
  const designIds = ordered.map(({ designId }) => designId);
  await lockDesigns(tx, order.customer_id, designIds);
  await closeQuotes(tx, designIds);
  await lockStock(tx);
  const shortOrders = await serveWaitingRings(tx, now);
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
    remainingVnd: await remainingOf(tx, {
      order,
      payments: known.map((item) =>
        item === deposit ? { ...item, status: 'SUCCEEDED' } : item,
      ),
    }),
    engravingTask: isPrintMissing
      ? 'FINGERPRINT'
      : waiting.length > 0
        ? 'CONFIRM'
        : undefined,
    shortOrders,
  };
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

async function orderedDesigns(
  tx: Transaction,
  orderId: string,
): Promise<Pick<OrderedDesign, 'designId' | 'boughtNow'>[]> {
  const rings = await tx.ring_items.findMany({
    where: { order_id: orderId },
    select: { design_snapshot: true },
  });
  // Two rings of one line have the same design.
  const byId = new Map(
    rings.map((ring) => {
      const design = readSnapshot(ring.design_snapshot);
      return [design.designId, design];
    }),
  );
  return [...byId.values()];
}
