import { Injectable } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { withdrawRequest } from '../../../shared/deliveries/delivery-requests';
import { endDeliveries } from '../../../shared/deliveries/settle-hold';
import { completeOrder } from '../../../shared/orders/complete-order';
import { remainingOf } from '../../../shared/orders/remaining';
import {
  deliveryProgress,
  isTaken,
} from '../../shared/domain/delivery-progress';
import { lockOrder } from '../../shared/infrastructure/lock-order';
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

@Injectable()
export class PrismaHandoverRepository implements HandoverRepository {
  constructor(private readonly prisma: PrismaService) {}

  handOver({
    orderId,
    recipientName,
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
      const isInStore =
        order.fulfillment_method === 'STORE_PICKUP' ||
        deliveryProgress(deliveries).failedParcel === 'BACK';
      if (!isInStore) return { refused: ORDER_REASONS.HANDOVER_IS_DELIVERY };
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
        note,
        now,
      });
      return { order: await noticedOrder(tx, order), warrantyUntil };
    });
  }

  listWaiting({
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
    return this.prisma.$queryRaw<WaitingOrder[]>`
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
  }
}
