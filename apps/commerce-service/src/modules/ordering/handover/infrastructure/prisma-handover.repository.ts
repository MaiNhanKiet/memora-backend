import { Injectable } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import {
  Prisma,
  type orders,
  type payments,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { withdrawRequest } from '../../../shared/deliveries/delivery-requests';
import { endDeliveries } from '../../../shared/deliveries/settle-hold';
import { daysCancelledByStore } from '../../../shared/deliveries/store-cancellations';
import { completeOrder } from '../../../shared/orders/complete-order';
import { remainingOf } from '../../../shared/orders/remaining';
import { RINGS_REFUSED } from '../../../shared/ring-production/rework-notes';
import {
  deliveryProgress,
  isFeeOwed,
  isFetchable,
  isTaken,
} from '../../shared/domain/delivery-progress';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import { openRefund } from '../../shared/infrastructure/open-refund';
import {
  lastDecision,
  ringsToRework,
  sendBackToWork,
} from '../../shared/infrastructure/rework-rings';
import { deliveriesOf } from '../../shared/infrastructure/stored-deliveries';
import { noticedOrder } from '../../shared/infrastructure/take-money';
import {
  isCollected,
  WAITS_FOR_CUSTOMER,
} from '../../shared/infrastructure/waits-for-customer';
import type {
  HandoverRepository,
  WaitingOrder,
} from '../application/handover.repository';

const FEE_BACK = 'Hoàn phí giao hàng: giao không được do cửa hàng';

@Injectable()
export class PrismaHandoverRepository implements HandoverRepository {
  constructor(private readonly prisma: PrismaService) {}

  handOver({
    orderId,
    recipientName,
    isCodeTaken,
    note,
    warrantyMonths,
    actorUserId,
    now,
  }: Parameters<HandoverRepository['handOver']>[0]): ReturnType<
    HandoverRepository['handOver']
  > {
    return this.prisma.$transaction(async (tx) => {
      const { order, payments } = await lockOrder(tx, orderId);
      const deliveries = await deliveriesOf(tx, orderId);
      if (isTaken(deliveries)) {
        return { refused: ORDER_REASONS.HANDOVER_IS_DELIVERY };
      }
      if (order.status === 'COMPLETED') return undefined;
      if (order.status !== 'READY_FOR_FULFILLMENT') {
        return { refused: ORDER_REASONS.NOT_READY };
      }
      const isDelivered = order.fulfillment_method === 'DELIVERY';
      const cancelledDays = await daysCancelledByStore(tx, [orderId]);
      const last = {
        deliveries,
        dayCancelledByStore: cancelledDays.get(orderId),
      };
      if (isDelivered && !isFetchable(last))
        return { refused: ORDER_REASONS.HANDOVER_IS_DELIVERY };
      const remainingVnd = await remainingOf(tx, { order, payments });
      if (remainingVnd > 0n) {
        return { refused: ORDER_REASONS.NOT_PAID, remainingVnd };
      }
      await endDeliveries(tx, { orderId, statuses: ['PROPOSED', 'HOLD'], now });
      await withdrawRequest(tx, { orderId, now, actorUserId });
      const warrantyUntil = await completeOrder(tx, {
        order,
        warrantyMonths,
        actorUserId,
        recipientName,
        checkedBy: isCodeTaken ? 'PICKUP_CODE' : 'STAFF',
        note,
        now,
      });
      const feeBackVnd =
        isDelivered && isFeeOwed(last)
          ? await giveFeeBack(tx, { order, payments, actorUserId, now })
          : undefined;
      return {
        order: await noticedOrder(tx, order),
        warrantyUntil,
        feeBackVnd,
      };
    });
  }

  refuse({
    orderId,
    reason,
    ringItemIds,
    actorUserId,
    now,
  }: Parameters<HandoverRepository['refuse']>[0]): ReturnType<
    HandoverRepository['refuse']
  > {
    return this.prisma.$transaction(async (tx) => {
      const { order, payments } = await lockOrder(tx, orderId);
      const rings = await ringsToRework(tx, { orderId, ringItemIds });
      if (typeof rings === 'string') return { refused: rings };
      const words = {
        resolved_as: 'REWORK',
        note: reason,
        ring_item_ids: rings,
      };
      if (order.status !== 'READY_FOR_FULFILLMENT') {
        // The answer of the first time was lost, or two people pressed.
        const isDone =
          order.status === 'PROCESSING' &&
          isSame(await lastDecision(tx, orderId, RINGS_REFUSED), words);
        return isDone ? undefined : { refused: ORDER_REASONS.NOT_READY };
      }
      const deliveries = await deliveriesOf(tx, orderId);
      if (isTaken(deliveries)) {
        return { refused: ORDER_REASONS.HANDOVER_IS_DELIVERY };
      }
      if (deliveryProgress(deliveries).failedParcel === 'AWAY') {
        return { refused: ORDER_REASONS.PARCEL_NOT_BACK };
      }
      const isAskedFor = payments.some(
        ({ payment_type, status }) =>
          payment_type === 'BALANCE' && status === 'PENDING',
      );
      if (isAskedFor) return { refused: ORDER_REASONS.BALANCE_CHANGED };
      await endDeliveries(tx, { orderId, statuses: ['PROPOSED', 'HOLD'], now });
      await withdrawRequest(tx, { orderId, now, actorUserId });
      await sendBackToWork(tx, rings, { now });
      await tx.orders.update({
        where: { id: orderId },
        data: { status: 'PROCESSING', updated_at: now },
      });
      await recordAudit(tx, {
        actorUserId,
        action: RINGS_REFUSED,
        entityType: 'orders',
        entityId: orderId,
        changes: { status: [order.status, 'PROCESSING'], ...words },
      });
      return undefined;
    });
  }

  async listWaiting({
    inStoreBy,
    maxFailures,
    limit,
    afterId,
  }: Parameters<HandoverRepository['listWaiting']>[0]): Promise<
    WaitingOrder[]
  > {
    const next = afterId
      ? Prisma.sql`AND o.id > ${afterId}::uuid`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      Omit<WaitingOrder, 'remainingVnd'>[]
    >`
      SELECT o.id AS "orderId", o.order_code AS "orderCode",
        o.customer_id AS "customerId", stay.since,
        ${isCollected(maxFailures)} AS "isCollected"
      FROM ordering.orders o
      CROSS JOIN LATERAL (
        SELECT greatest(
          (SELECT max(a.created_at) FROM platform.audit_events a
            WHERE a.entity_type = 'orders' AND a.entity_id = o.id
              AND a.action = 'ORDER_READY'),
          (SELECT max(d.returned_at) FROM fulfillment.deliveries d
            WHERE d.order_id = o.id)
        ) AS since
      ) AS stay
      WHERE ${WAITS_FOR_CUSTOMER} AND stay.since <= ${inStoreBy} ${next}
      ORDER BY o.id
      LIMIT ${limit}`;
    const waiting: WaitingOrder[] = [];
    for (const row of rows) {
      const { orderId } = row;
      const order = await this.prisma.orders.findUniqueOrThrow({
        where: { id: orderId },
      });
      const payments = await this.prisma.payments.findMany({
        where: { order_id: orderId },
      });
      const remainingVnd = await remainingOf(this.prisma, { order, payments });
      waiting.push({ ...row, remainingVnd });
    }
    return waiting;
  }
}

/**
 * The order is paid in full, so without its fee it is overpaid by it: also when this refund fails, or cannot
 * be opened because another one is, a Manager can open one for the same amount.
 */
async function giveFeeBack(
  tx: Prisma.TransactionClient,
  {
    order,
    payments,
    actorUserId,
    now,
  }: {
    readonly order: orders;
    readonly payments: readonly payments[];
    readonly actorUserId: string;
    readonly now: Date;
  },
): Promise<bigint | undefined> {
  const feeVnd = order.delivery_fee_vnd;
  if (feeVnd === 0n) return undefined;
  await tx.orders.update({
    where: { id: order.id },
    data: { delivery_fee_vnd: 0n },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'ORDER_DELIVERY_FEE_DROPPED',
    entityType: 'orders',
    entityId: order.id,
    changes: { delivery_fee_vnd: [Number(feeVnd), 0] },
  });
  await openRefund(tx, {
    orderId: order.id,
    payments,
    amountVnd: feeVnd,
    limitVnd: feeVnd,
    reason: FEE_BACK,
    actorUserId,
    now,
  });
  return feeVnd;
}

function isSame(
  said: unknown,
  words: { readonly note: string; readonly ring_item_ids: readonly string[] },
): boolean {
  const last = said as typeof words | undefined;
  return (
    last?.note === words.note &&
    last.ring_item_ids.join() === words.ring_item_ids.join()
  );
}
