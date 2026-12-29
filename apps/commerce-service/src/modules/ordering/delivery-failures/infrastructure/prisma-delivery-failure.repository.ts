import { Injectable } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import type {
  deliveries,
  orders,
  Prisma,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { isStoreOnly } from '../../../shared/deliveries/customer-failures';
import { readLostParcels } from '../../../shared/deliveries/lost-parcels';
import { DELIVERY_PLAN_TRANSACTION } from '../../../shared/deliveries/lock-delivery-plan';
import { DELIVERY_FAILURE_DECIDED } from '../../../shared/ring-production/rework-notes';
import {
  lockStock,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import {
  describePart,
  issuedPartsOf,
} from '../../../shared/stock-levels/issued-parts';
import { scrapIssued } from '../../../shared/stock-levels/move-stock';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import type {
  DeliveryFailureDecision,
  DeliveryFailureRepository,
  Resolved,
} from '../application/delivery-failure.repository';

type Transaction = Prisma.TransactionClient;
/** The last delivery that failed. */
interface Failed {
  readonly delivery: deliveries | null;
  readonly isLost: boolean;
}

@Injectable()
export class PrismaDeliveryFailureRepository implements DeliveryFailureRepository {
  constructor(private readonly prisma: PrismaService) {}

  resolve(decision: DeliveryFailureDecision): Promise<Resolved> {
    return this.prisma.$transaction(async (tx) => {
      const { order } = await lockOrder(tx, decision.orderId);
      const failed = await lastFailed(tx, order.id);
      const rings = await ringsToRework(tx, decision, failed.isLost);
      if (typeof rings === 'string') return { refused: rings };
      if (order.status !== 'DELIVERY_FAILED') {
        return (await isDecided(tx, decision, rings))
          ? {}
          : { refused: ORDER_REASONS.NOT_DELIVERY_FAILED };
      }
      const { action, faultParty } = decision;
      if (failed.isLost && !(action === 'REWORK' && faultParty === 'MEMORA')) {
        return { refused: ORDER_REASONS.PARCEL_LOST };
      }
      return decide(tx, order, decision, failed, rings);
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

async function lastFailed(tx: Transaction, orderId: string): Promise<Failed> {
  const delivery = await tx.deliveries.findFirst({
    where: { order_id: orderId, status: { in: ['FAILED', 'REJECTED'] } },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  const lost = await readLostParcels(tx, delivery ? [delivery.id] : []);
  return { delivery, isLost: lost.size > 0 };
}

/** In the order of their numbers, or why it cannot be. Of a lost parcel every ring, whatever was asked. */
async function ringsToRework(
  tx: Transaction,
  { orderId, action, ringItemIds }: DeliveryFailureDecision,
  isLost: boolean,
): Promise<string[] | string> {
  if (action !== 'REWORK') return [];
  const rings = await tx.ring_items.findMany({
    where: { order_id: orderId },
    select: { id: true },
    orderBy: { item_no: 'asc' },
  });
  const known = rings.map(({ id }) => id);
  if (ringItemIds.length === 0) {
    return known.length === 1 || isLost
      ? known
      : ORDER_REASONS.REWORK_RINGS_REQUIRED;
  }
  const asked = known.filter((id) => ringItemIds.includes(id));
  if (asked.length !== ringItemIds.length) return ORDER_REASONS.RING_NOT_FOUND;
  return isLost ? known : asked;
}

/** The answer of the first time was lost, or two people decided the same. */
async function isDecided(
  tx: Transaction,
  { orderId, action, faultParty, note }: DeliveryFailureDecision,
  rings: readonly string[],
): Promise<boolean> {
  const last = await tx.audit_events.findFirst({
    where: {
      entity_type: 'orders',
      entity_id: orderId,
      action: DELIVERY_FAILURE_DECIDED,
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { changes: true },
  });
  const said = last?.changes as ReturnType<typeof wordsOf> | null | undefined;
  return (
    said !== null &&
    said !== undefined &&
    said.resolved_as === action &&
    said.fault === faultParty &&
    said.note === note &&
    said.ring_item_ids.join() === rings.join()
  );
}

async function decide(
  tx: Transaction,
  order: orders,
  decision: DeliveryFailureDecision,
  { delivery, isLost }: Failed,
  rings: readonly string[],
): Promise<Resolved> {
  const { action, faultParty, maxFailures, actorUserId, now } = decision;
  if (!delivery?.returned_at) return { refused: ORDER_REASONS.PARCEL_NOT_BACK };
  await tx.deliveries.update({
    where: { id: delivery.id },
    data: { fault_party: faultParty, updated_at: now },
  });
  const lostRings = isLost ? await writeOffRings(tx, decision) : undefined;
  if (rings.length > 0) {
    // They keep their parts and their serial number: Production gives them out once more. Those that are
    // made again get another number at the quality check.
    const { count } = await tx.ring_items.updateMany({
      where: { id: { in: [...rings] }, status: 'QC_PASSED' },
      data: {
        status: 'PREPARING',
        ...(isLost && { serial_no: null }),
        updated_at: now,
      },
    });
    if (count !== rings.length) {
      throw new Error('A ring of a delivered order was not finished');
    }
  }
  const status = action === 'REWORK' ? 'PROCESSING' : 'READY_FOR_FULFILLMENT';
  await tx.orders.update({
    where: { id: order.id },
    data: { status, updated_at: now },
  });
  await recordAudit(tx, {
    actorUserId,
    action: DELIVERY_FAILURE_DECIDED,
    entityType: 'orders',
    entityId: order.id,
    changes: {
      status: [order.status, status],
      delivery_id: delivery.id,
      fault_party: [delivery.fault_party, faultParty],
      ...wordsOf(decision, rings),
      ...(lostRings && { parcel_lost: true, ...lostRings }),
    },
  });
  if (isLost) {
    return {
      remade: {
        deliveryId: delivery.id,
        orderCode: order.order_code,
        customerId: order.customer_id,
        // As after a deposit. This one was paid long ago, so its rings come first.
        shortOrders: await serveWaitingRings(tx, now),
      },
    };
  }
  if (action === 'REWORK') return {};
  return {
    ringsBack: {
      order: {
        orderId: order.id,
        orderCode: order.order_code,
        customerId: order.customer_id,
      },
      deliveryId: delivery.id,
      isStoreOnly: await isStoreOnly(tx, order.id, maxFailures),
    },
  };
}

/**
 * Nothing of the lost rings comes back into the stock: their parts and the blanks of the workshop are
 * SCRAPPED, once and for all. Their price and engravings stay, so the customer pays nothing.
 */
async function writeOffRings(
  tx: Transaction,
  { orderId, note, now }: DeliveryFailureDecision,
) {
  await lockStock(tx);
  const issued = await issuedPartsOf(tx, orderId);
  await scrapIssued(tx, issued, now);
  const blanks = await tx.custom_blank_orders.updateMany({
    where: {
      status: 'ISSUED',
      ring_item_components: { ring_items: { order_id: orderId } },
    },
    data: { status: 'SCRAPPED', reason: note, updated_at: now },
  });
  const rings = await tx.ring_items.findMany({
    where: { order_id: orderId },
    select: { serial_no: true },
    orderBy: { item_no: 'asc' },
  });
  return {
    serial_nos: rings.map(({ serial_no }) => serial_no),
    parts_scrapped: issued.map(describePart),
    workshop_blanks_scrapped: blanks.count,
  };
}

/** What `isDecided` compares. */
function wordsOf(
  { action, faultParty, note }: DeliveryFailureDecision,
  rings: readonly string[],
) {
  return {
    resolved_as: action,
    fault: faultParty,
    note,
    ring_item_ids: [...rings],
  };
}
