import {
  WORK_ORDER_REASONS,
  type RingItemStatus,
  type WorkOrderState,
} from '@app/contracts';
import type {
  orders,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import type { ChangedWork } from '../application/production-notices';
import { WITH_RING, type WorkOrderRow } from './work-order-row';

type Transaction = Prisma.TransactionClient;

export interface LockedWork {
  readonly order: orders;
  readonly payments: payments[];
  readonly work: WorkOrderRow;
}

/**
 * Runs `change` with the order locked, which is the lock of its work orders, rings and engravings too.
 * What needs the stock locks it after that. `jewelerUserId`: the work of another Jeweler is not found.
 */
export async function changeWorkOrder<T>(
  prisma: PrismaService,
  {
    workOrderId,
    jewelerUserId,
  }: { readonly workOrderId: string; readonly jewelerUserId?: string },
  change: (tx: Transaction, locked: LockedWork) => Promise<T>,
): Promise<T> {
  // The order of a work order never changes, so it can be read before the lock.
  const found = await prisma.work_orders.findUnique({
    where: { id: workOrderId },
    select: { ring_items: { select: { order_id: true } } },
  });
  if (!found) throw new Refusal(WORK_ORDER_REASONS.NOT_FOUND);
  return prisma.$transaction(async (tx) => {
    const locked = await lockOrder(tx, found.ring_items.order_id);
    const work = await tx.work_orders.findUniqueOrThrow({
      where: { id: workOrderId },
      include: WITH_RING,
    });
    if (jewelerUserId && work.jeweler_user_id !== jewelerUserId) {
      throw new Refusal(WORK_ORDER_REASONS.NOT_FOUND);
    }
    return change(tx, { ...locked, work });
  });
}

export function requireState(
  work: WorkOrderRow,
  ...possible: readonly WorkOrderState[]
): void {
  if (!possible.some((state) => state === work.status)) {
    throw new Refusal(WORK_ORDER_REASONS.STATE_CHANGED);
  }
}

/**
 * The work order and its ring go on together. A ring the customer already received stays QC_PASSED
 * during work under warranty: its claim says what happens to it.
 */
export async function moveWork(
  tx: Transaction,
  work: WorkOrderRow,
  {
    to,
    ring,
    data = {},
    now,
  }: {
    readonly to: WorkOrderState;
    readonly ring: {
      readonly from: RingItemStatus;
      readonly to: RingItemStatus;
      readonly serialNo?: string;
    };
    readonly data?: Prisma.work_ordersUncheckedUpdateManyInput;
    readonly now: Date;
  },
): Promise<void> {
  const moved = await tx.work_orders.updateMany({
    where: { id: work.id, status: work.status },
    data: { ...data, status: to, updated_at: now },
  });
  const isMoved =
    moved.count === 1 &&
    (work.work_type === 'WARRANTY' ||
      (
        await tx.ring_items.updateMany({
          where: { id: work.ring_item_id, status: ring.from },
          data: { status: ring.to, serial_no: ring.serialNo, updated_at: now },
        })
      ).count === 1);
  if (!isMoved) throw new Refusal(WORK_ORDER_REASONS.STATE_CHANGED);
}

/** In the history of the order, where staff look. */
export async function recordWork(
  tx: Transaction,
  work: WorkOrderRow,
  action: string,
  /** Undefined: the system. */
  actorUserId: string | undefined,
  changes: Prisma.InputJsonObject = {},
): Promise<void> {
  await recordAudit(tx, {
    actorUserId,
    action,
    entityType: 'orders',
    entityId: work.ring_items.order_id,
    changes: {
      work_order: work.work_order_code,
      item_no: work.ring_items.item_no,
      ...changes,
    },
  });
}

export function toChangedWork(
  work: WorkOrderRow,
  jewelerUserId = work.jeweler_user_id,
): ChangedWork {
  const { orders: order } = work.ring_items;
  return {
    workOrderId: work.id,
    workOrderCode: work.work_order_code,
    jewelerUserId,
    orderId: order.id,
    orderCode: order.order_code,
    customerId: order.customer_id,
  };
}
