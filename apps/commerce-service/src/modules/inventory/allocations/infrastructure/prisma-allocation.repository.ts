import { Injectable } from '@nestjs/common';
import { ALLOCATION_REASONS } from '@app/contracts';
import {
  Prisma,
  type orders,
  type work_orders,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { isExchangeWork } from '../../../shared/claims/exchange-in-work';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import { OPEN_WORK } from '../../../shared/ring-production/end-production';
import {
  holdStones,
  lockStock,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import {
  releaseHeld,
  returnIssued,
  scrapIssued,
  scrapSomeIssued,
} from '../../../shared/stock-levels/move-stock';
import { PART_NAMES, partName } from '../../../shared/stock-levels/part-name';
import type {
  AllocationChange,
  AllocationRepository,
  StoredRingStock,
} from '../application/allocation.repository';

type Transaction = Prisma.TransactionClient;
type Input<K extends keyof AllocationRepository> = Parameters<
  AllocationRepository[K]
>[0];

const WITH_PART = {
  stock_lots: true,
  ring_item_components: {
    include: { ...PART_NAMES, ring_items: { select: { item_no: true } } },
  },
} satisfies Prisma.stock_allocationsInclude;

type AllocationRow = Prisma.stock_allocationsGetPayload<{
  include: typeof WITH_PART;
}>;

@Injectable()
export class PrismaAllocationRepository implements AllocationRepository {
  constructor(private readonly prisma: PrismaService) {}

  scrap({ quantity, ...input }: Input<'scrap'>): Promise<AllocationChange> {
    return this.change(input, async (tx, order, held) => {
      if (held.status !== 'ISSUED') {
        throw new Refusal(ALLOCATION_REASONS.STATE_CHANGED);
      }
      const work = await requireOpenRing(tx, order, held);
      if (quantity > held.quantity) {
        throw new Refusal(ALLOCATION_REASONS.QUANTITY_TOO_LARGE);
      }
      if (quantity === held.quantity) {
        await scrapIssued(tx, [held], input.now);
      } else {
        await scrapSomeIssued(tx, held, quantity, input.now);
      }
      await record(tx, order, held, 'ORDER_PART_SCRAPPED', input, quantity);
      if (await isRepair(tx, work)) {
        await replace(tx, held, quantity, input.now);
      }
      return serveWaitingRings(tx, input.now);
    });
  }

  release({
    damagedQuantity,
    ...input
  }: Input<'release'>): Promise<AllocationChange> {
    return this.change(input, async (tx, order, held) => {
      if (held.status === 'ISSUED') {
        // Broken pieces of an issued part are scrapped.
        if (damagedQuantity > 0) {
          throw new Refusal(ALLOCATION_REASONS.STATE_CHANGED);
        }
        const work = await requireOpenRing(tx, order, held);
        const isRepaired = await isRepair(tx, work);
        // The parts the ring was made of belong to the customer.
        if (isRepaired && work && held.created_at < work.created_at) {
          throw new Refusal(ALLOCATION_REASONS.STATE_CHANGED);
        }
        await returnIssued(tx, [held], input);
        await record(
          tx,
          order,
          held,
          'ORDER_PART_RETURNED',
          input,
          held.quantity,
        );
        if (isRepaired) {
          await replace(tx, held, held.quantity, input.now);
        }
        return serveWaitingRings(tx, input.now);
      }
      if (held.status !== 'RESERVED') {
        throw new Refusal(ALLOCATION_REASONS.STATE_CHANGED);
      }
      if (damagedQuantity > held.quantity) {
        throw new Refusal(ALLOCATION_REASONS.QUANTITY_TOO_LARGE);
      }
      await releaseHeld(tx, [held], input.now);
      if (damagedQuantity > 0) await writeOff(tx, held, damagedQuantity, input);
      await record(
        tx,
        order,
        held,
        'ORDER_PART_RELEASED',
        { ...input, damagedQuantity },
        held.quantity,
      );
      if (await isRepair(tx, await openWorkOf(tx, held))) {
        await replace(
          tx,
          held,
          held.quantity,
          input.now,
          damagedQuantity > 0 ? undefined : held.stock_lot_id,
        );
        return serveWaitingRings(tx, input.now);
      }
      // What is left of the lot is good once the broken pieces are gone. Without broken pieces the
      // Manager does not want this lot for the ring at all.
      if (damagedQuantity > 0) return serveWaitingRings(tx, input.now);
      const shortOrders = await serveWaitingRings(tx, input.now, {
        componentId: held.ring_item_component_id,
        lotId: held.stock_lot_id,
      });
      const { allocations, quantity } = await readPart(tx, held);
      const covered = allocations.reduce((sum, item) => sum + item.quantity, 0);
      // A blocked lot has to be emptied even when the ring waits then.
      if (covered < quantity && held.stock_lots.status === 'ACTIVE') {
        throw new Refusal(ALLOCATION_REASONS.NO_OTHER_LOT);
      }
      return shortOrders;
    });
  }

  private async change(
    { allocationId }: { readonly allocationId: string },
    work: (
      tx: Transaction,
      order: orders,
      held: AllocationRow,
    ) => Promise<AllocationChange['shortOrders']>,
  ): Promise<AllocationChange> {
    // The order of a part never changes, so it can be read before the lock.
    const found = await this.prisma.stock_allocations.findUnique({
      where: { id: allocationId },
      select: {
        ring_item_components: {
          select: { ring_items: { select: { order_id: true } } },
        },
      },
    });
    if (!found) throw new Refusal(ALLOCATION_REASONS.NOT_FOUND);
    return this.prisma.$transaction(async (tx) => {
      const { order } = await lockOrder(
        tx,
        found.ring_item_components.ring_items.order_id,
      );
      await lockStock(tx);
      const held = await tx.stock_allocations.findUniqueOrThrow({
        where: { id: allocationId },
        include: WITH_PART,
      });
      const shortOrders = await work(tx, order, held);
      return { part: await readPart(tx, held), shortOrders };
    });
  }
}

/**
 * A part leaves a ring while a Jeweler works on it, or when its order is over and only the parts are
 * left to settle. In a ring that waits for its check or passed it, every part has to stay.
 */
async function requireOpenRing(
  tx: Transaction,
  order: orders,
  held: AllocationRow,
): Promise<work_orders | null> {
  if (order.status === 'REFUND_PENDING' || order.status === 'CANCELLED') {
    return null;
  }
  const work = await openWorkOf(tx, held);
  if (work?.status !== 'IN_PROGRESS') {
    throw new Refusal(ALLOCATION_REASONS.RING_NOT_IN_WORK);
  }
  return work;
}

function openWorkOf(
  tx: Transaction,
  held: AllocationRow,
): Promise<work_orders | null> {
  return tx.work_orders.findFirst({
    where: {
      ring_item_id: held.ring_item_components.ring_item_id,
      status: { in: [...OPEN_WORK] },
    },
  });
}

/** Not a ring that is made again: that one waits for its parts like any other new ring. */
async function isRepair(
  tx: Transaction,
  work: work_orders | null,
): Promise<boolean> {
  return work?.work_type === 'WARRANTY' && !(await isExchangeWork(tx, work.id));
}

/**
 * The order of a repaired ring is over, so nobody serves it later: the same stone from another lot is held
 * at once, or nothing changes and the repair is stopped instead. The ring itself has no replacement.
 */
async function replace(
  tx: Transaction,
  { ring_item_component_id, ring_item_components: part }: AllocationRow,
  quantity: number,
  now: Date,
  exceptLotId?: string,
): Promise<void> {
  const isHeld =
    part.gemstone_id !== null &&
    (await holdStones(
      tx,
      [
        {
          componentId: ring_item_component_id,
          skuId: part.gemstone_id,
          quantity,
          exceptLotId,
        },
      ],
      now,
    ));
  if (!isHeld) throw new Refusal(ALLOCATION_REASONS.NO_OTHER_LOT);
}

/** Broken in the store room: they leave the lot (Inventory document, 4.2). */
async function writeOff(
  tx: Transaction,
  held: AllocationRow,
  quantity: number,
  {
    reason,
    actorUserId,
    now,
  }: { reason: string; actorUserId: string; now: Date },
): Promise<void> {
  await tx.stock_lots.update({
    where: { id: held.stock_lot_id },
    data: { quantity_on_hand: { decrement: quantity }, updated_at: now },
  });
  await tx.stock_movements.create({
    data: {
      stock_lot_id: held.stock_lot_id,
      movement_type: 'ADJUST',
      quantity_change: -quantity,
      reason,
      performed_by_user_id: actorUserId,
      created_at: now,
    },
  });
}

async function record(
  tx: Transaction,
  order: orders,
  held: AllocationRow,
  action: string,
  {
    reason,
    actorUserId,
    damagedQuantity,
  }: { reason: string; actorUserId: string; damagedQuantity?: number },
  quantity: number,
): Promise<void> {
  const { ring_item_components: part } = held;
  await recordAudit(tx, {
    actorUserId,
    action,
    entityType: 'orders',
    entityId: order.id,
    changes: {
      allocation_id: held.id,
      item_no: part.ring_items.item_no,
      part: partName(part).name,
      ...(part.position_code && { position_code: part.position_code }),
      lot_code: held.stock_lots.lot_code,
      quantity,
      ...(damagedQuantity && { damaged_quantity: damagedQuantity }),
      reason,
    },
  });
}

async function readPart(
  tx: Transaction,
  { ring_item_component_id }: AllocationRow,
): Promise<StoredRingStock> {
  const part = await tx.ring_item_components.findUniqueOrThrow({
    where: { id: ring_item_component_id },
    include: {
      ...PART_NAMES,
      ring_items: { select: { order_id: true } },
      stock_allocations: {
        where: { status: { in: ['RESERVED', 'ISSUED'] } },
        include: { stock_lots: { select: { lot_code: true } } },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      },
    },
  });
  return {
    componentId: part.id,
    ringItemId: part.ring_item_id,
    orderId: part.ring_items.order_id,
    ...partName(part),
    positionCode: part.position_code ?? undefined,
    quantity: part.quantity,
    allocations: part.stock_allocations.map((item) => ({
      allocationId: item.id,
      lotId: item.stock_lot_id,
      lotCode: item.stock_lots.lot_code,
      quantity: item.quantity,
      status: item.status as 'RESERVED' | 'ISSUED',
    })),
  };
}
