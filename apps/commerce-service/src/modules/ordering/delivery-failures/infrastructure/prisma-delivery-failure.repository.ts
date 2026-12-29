import { Injectable } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import type { orders, Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { isStoreOnly } from '../../../shared/deliveries/customer-failures';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import type {
  DeliveryFailureDecision,
  DeliveryFailureRepository,
} from '../application/delivery-failure.repository';

type Transaction = Prisma.TransactionClient;
type Resolved = ReturnType<DeliveryFailureRepository['resolve']>;

const RESOLVED = 'ORDER_DELIVERY_FAILURE_RESOLVED';

@Injectable()
export class PrismaDeliveryFailureRepository implements DeliveryFailureRepository {
  constructor(private readonly prisma: PrismaService) {}

  resolve(decision: DeliveryFailureDecision): Resolved {
    return this.prisma.$transaction(async (tx) => {
      const { order } = await lockOrder(tx, decision.orderId);
      const rings = await ringsToRework(tx, decision);
      if (typeof rings === 'string') return { refused: rings };
      if (order.status !== 'DELIVERY_FAILED') {
        return (await isDecided(tx, decision, rings))
          ? {}
          : { refused: ORDER_REASONS.NOT_DELIVERY_FAILED };
      }
      return decide(tx, order, decision, rings);
    });
  }
}

/** In the order of their numbers, or why it cannot be. */
async function ringsToRework(
  tx: Transaction,
  { orderId, action, ringItemIds }: DeliveryFailureDecision,
): Promise<string[] | string> {
  if (action !== 'REWORK') return [];
  const rings = await tx.ring_items.findMany({
    where: { order_id: orderId },
    select: { id: true },
    orderBy: { item_no: 'asc' },
  });
  const known = rings.map(({ id }) => id);
  if (ringItemIds.length === 0) {
    return known.length === 1 ? known : ORDER_REASONS.REWORK_RINGS_REQUIRED;
  }
  const asked = known.filter((id) => ringItemIds.includes(id));
  return asked.length === ringItemIds.length
    ? asked
    : ORDER_REASONS.RING_NOT_FOUND;
}

/** The answer of the first time was lost, or two people decided the same. */
async function isDecided(
  tx: Transaction,
  { orderId, action, faultParty, note }: DeliveryFailureDecision,
  rings: readonly string[],
): Promise<boolean> {
  const last = await tx.audit_events.findFirst({
    where: { entity_type: 'orders', entity_id: orderId, action: RESOLVED },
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
  rings: readonly string[],
): Resolved {
  const { action, faultParty, maxFailures, actorUserId, now } = decision;
  const delivery = await tx.deliveries.findFirst({
    where: { order_id: order.id, status: { in: ['FAILED', 'REJECTED'] } },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  if (!delivery?.returned_at) return { refused: ORDER_REASONS.PARCEL_NOT_BACK };
  await tx.deliveries.update({
    where: { id: delivery.id },
    data: { fault_party: faultParty, updated_at: now },
  });
  if (rings.length > 0) {
    // They keep their parts and their serial number: Production gives them out once more.
    const { count } = await tx.ring_items.updateMany({
      where: { id: { in: [...rings] }, status: 'QC_PASSED' },
      data: { status: 'PREPARING', updated_at: now },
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
    action: RESOLVED,
    entityType: 'orders',
    entityId: order.id,
    changes: {
      status: [order.status, status],
      delivery_id: delivery.id,
      fault_party: [delivery.fault_party, faultParty],
      ...wordsOf(decision, rings),
    },
  });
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
