import { Injectable } from '@nestjs/common';
import {
  ORDER_REASONS,
  SHORTAGE_REASONS,
  type ShortageChoice,
} from '@app/contracts';
import { Prisma, type payments } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { toStoredLines } from '../../../shared/ring-designs/price-lines-json';
import { totalOf } from '../../../shared/orders/remaining';
import {
  lockStock,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import type { V3Client } from '../../../shared/v3-client';
import { refundableOf } from '../../shared/domain/refundable';
import {
  choicesFor,
  isAnswered,
  type StoredShortage,
} from '../../shared/domain/shortage';
import {
  swapLines,
  swapSnapshotStone,
  type Substitute,
} from '../../shared/domain/swap-stone';
import { cancelPaidOrder } from '../../shared/infrastructure/cancel-paid-order';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import {
  findSubstitutes,
  linesOf,
  missingStoneOf,
  PART_OF_RING,
  type RingPart,
} from '../../shared/infrastructure/find-substitutes';
import { toStored } from '../../shared/infrastructure/open-refund';
import { toStoredShortage } from '../../shared/infrastructure/shortage-row';
import type { StoredSnapshot } from '../../shared/infrastructure/stored-order-json';
import type {
  Chosen,
  CustomerChoice,
  Refused,
  ShortageKey,
  ShortageRepository,
} from '../application/shortage.repository';
import { asksAgain, isSameAnswer } from '../domain/manager-answer';

type Transaction = Prisma.TransactionClient;
type Locked = Awaited<ReturnType<typeof lockOrder>>;

const CANCELLED_BY_CUSTOMER = 'Khách hủy vì thiếu nguyên liệu';

const WITH_PART = {
  ring_item_components: { include: PART_OF_RING },
} satisfies Prisma.material_shortagesInclude;

interface OpenShortage {
  readonly shortage: StoredShortage;
  readonly part: RingPart;
}

@Injectable()
export class PrismaShortageRepository implements ShortageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async answer({
    shortageId,
    answer,
    actorUserId,
    now,
  }: Parameters<ShortageRepository['answer']>[0]): ReturnType<
    ShortageRepository['answer']
  > {
    // The order of a part never changes, so it can be read before the lock.
    const found = await this.prisma.material_shortages.findUnique({
      where: { id: shortageId },
      select: {
        ring_item_components: {
          select: { ring_items: { select: { order_id: true } } },
        },
      },
    });
    if (!found) return { refused: SHORTAGE_REASONS.NOT_FOUND };
    const orderId = found.ring_item_components.ring_items.order_id;
    return this.prisma.$transaction(async (tx) => {
      const { order } = await lockOrder(tx, orderId);
      await lockStock(tx);
      const open = await openShortage(tx, { orderId, shortageId });
      if ('refused' in open) return open;
      const { shortage } = open;
      if (isSameAnswer(shortage, answer)) return {};
      const isAskedAgain =
        shortage.choice !== undefined && asksAgain(shortage, answer);
      await tx.material_shortages.update({
        where: { id: shortageId },
        data: {
          expected_at: answer.expectedAt ? new Date(answer.expectedAt) : null,
          unavailable: answer.isUnavailable,
          manager_note: answer.note ?? null,
          ...(isAskedAgain && { customer_choice: null, chosen_at: null }),
          updated_at: now,
        },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'ORDER_SHORTAGE_ANSWERED',
        entityType: 'orders',
        entityId: orderId,
        changes: {
          ...identityOf(shortage),
          expected_at: [shortage.expectedAt ?? null, answer.expectedAt ?? null],
          unavailable: [shortage.isUnavailable, answer.isUnavailable],
          manager_note: [shortage.note ?? null, answer.note ?? null],
          ...(isAskedAgain && {
            customer_choice: [shortage.choice ?? null, null],
          }),
        },
      });
      return {
        changed: {
          ...answer,
          orderId,
          orderCode: order.order_code,
          customerId: isOrderInWork(order) ? order.customer_id : undefined,
          partName: shortage.name,
        },
      };
    });
  }

  async substitutes(
    key: ShortageKey,
    now: Date,
  ): Promise<Substitute[] | Refused> {
    const open = await openShortage(this.prisma, key);
    if ('refused' in open) return open;
    const order = await this.prisma.orders.findUniqueOrThrow({
      where: { id: key.orderId },
    });
    if (!isOrderInWork(order)) {
      return { refused: SHORTAGE_REASONS.CHOICE_NOT_POSSIBLE };
    }
    const found = await findSubstitutes(this.prisma, open.part, now);
    return found.map(({ shown }) => shown);
  }

  choose({
    choice,
    actorUserId,
    now,
    ...key
  }: Parameters<ShortageRepository['choose']>[0]): Promise<Chosen | Refused> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockOrder(tx, key.orderId);
      await lockStock(tx);
      const open = await openShortage(tx, key);
      if ('refused' in open) return open;
      if (!isOrderInWork(locked.order)) {
        return { refused: SHORTAGE_REASONS.CHOICE_NOT_POSSIBLE };
      }
      const { shortage } = open;
      // Whether a stone is left is found out below, with the one that was chosen.
      if (!choicesFor(shortage, true).includes(choice.kind)) {
        return {
          refused: isAnswered(shortage)
            ? SHORTAGE_REASONS.CHOICE_NOT_POSSIBLE
            : SHORTAGE_REASONS.NOT_ANSWERED,
        };
      }
      switch (choice.kind) {
        case 'WAIT':
          return wait(tx, locked, shortage, actorUserId, now);
        case 'SUBSTITUTE':
          return substitute(tx, locked, open, choice, actorUserId, now);
        case 'CANCEL':
          return cancel(tx, locked, shortage, actorUserId, now);
      }
    });
  }
}

/** A ring that is made again after the handover stays as it was: the customer chooses nothing for it. */
function isOrderInWork({ status }: Locked['order']): boolean {
  return status === 'PROCESSING';
}

/** What stands in the way is only known for sure while the order and the stock are locked. */
async function openShortage(
  client: V3Client,
  { orderId, shortageId }: ShortageKey,
): Promise<OpenShortage | Refused> {
  const row = await client.material_shortages.findFirst({
    where: {
      id: shortageId,
      ring_item_components: { ring_items: { order_id: orderId } },
    },
    include: WITH_PART,
  });
  if (!row) return { refused: SHORTAGE_REASONS.NOT_FOUND };
  if (row.closed_at) return { refused: SHORTAGE_REASONS.CLOSED };
  return { shortage: toStoredShortage(row), part: row.ring_item_components };
}

async function wait(
  tx: Transaction,
  { order }: Locked,
  shortage: StoredShortage,
  actorUserId: string,
  now: Date,
): Promise<Chosen> {
  if (shortage.choice !== 'WAIT') {
    await saveChoice(tx, shortage.id, 'WAIT', now);
    await recordAudit(tx, {
      actorUserId,
      action: 'ORDER_SHORTAGE_WAIT_CHOSEN',
      entityType: 'orders',
      entityId: order.id,
      changes: {
        ...identityOf(shortage),
        customer_choice: [shortage.choice ?? null, 'WAIT'],
        expected_at: [null, shortage.expectedAt ?? null],
      },
    });
  }
  return { orderCode: order.order_code, shortOrders: [] };
}

async function cancel(
  tx: Transaction,
  locked: Locked,
  shortage: StoredShortage,
  actorUserId: string,
  now: Date,
): Promise<Chosen | Refused> {
  const cancelled = await cancelPaidOrder(tx, locked, {
    reason: CANCELLED_BY_CUSTOMER,
    actorUserId,
    // The customer does not wait for a Manager to look at what the Jeweler has.
    issuedParts: 'LATER',
    now,
  });
  if ('refused' in cancelled) return cancelled;
  await saveChoice(tx, shortage.id, 'CANCEL', now);
  return {
    orderCode: locked.order.order_code,
    shortOrders: cancelled.shortOrders,
    endedWork: cancelled.endedWork,
    refund: { cause: 'CUSTOMER_CANCELLED', amountVnd: cancelled.refundVnd },
  };
}

/** Another stone in the ring, never dearer for the customer. The deposit stays as it is. */
async function substitute(
  tx: Transaction,
  { order, payments }: Locked,
  { shortage, part }: OpenShortage,
  choice: Extract<CustomerChoice, { kind: 'SUBSTITUTE' }>,
  actorUserId: string,
  now: Date,
): Promise<Chosen | Refused> {
  const missing = missingStoneOf(part);
  const found = (await findSubstitutes(tx, part, now)).find(
    ({ shown }) => shown.gemstoneId === choice.gemstoneId,
  );
  if (!missing || !found) {
    return { refused: SHORTAGE_REASONS.SUBSTITUTE_NOT_AVAILABLE };
  }
  const { ringPriceVnd, differenceVnd, sku } = found.shown;
  if (ringPriceVnd !== choice.expectedPriceVnd) {
    return { refused: ORDER_REASONS.PRICE_CHANGED, priceVnd: ringPriceVnd };
  }
  const { ring_items: ring } = part;
  const oldSku = part.gemstones?.sku ?? '';
  const snapshot = ring.design_snapshot as unknown as StoredSnapshot;
  await tx.ring_item_components.update({
    where: { id: part.id },
    data: { gemstone_id: choice.gemstoneId },
  });
  await tx.ring_items.update({
    where: { id: ring.id },
    data: {
      price_vnd: ringPriceVnd,
      price_snapshot: {
        ...(ring.price_snapshot as Prisma.JsonObject),
        lines: toStoredLines(swapLines(linesOf(part), missing, found.priced)),
        total_vnd: Number(ringPriceVnd),
      },
      design_snapshot: {
        ...(ring.design_snapshot as Prisma.JsonObject),
        stones: {
          ...snapshot.stones,
          [missing.positionCode]: swapSnapshotStone(
            snapshot.stones[missing.positionCode] ?? '',
            missing.quantity,
            oldSku,
            sku,
          ),
        },
      },
      updated_at: now,
    },
  });
  await tx.orders.update({
    where: { id: order.id },
    data: { updated_at: now },
  });
  await saveChoice(tx, shortage.id, 'SUBSTITUTE', now);
  await recordAudit(tx, {
    actorUserId,
    action: 'ORDER_STONE_SWAPPED',
    entityType: 'orders',
    entityId: order.id,
    changes: {
      ...identityOf(shortage),
      gemstone_sku: [oldSku, sku],
      ring_price_vnd: [Number(ring.price_vnd), Number(ringPriceVnd)],
    },
  });
  // Holds the stone when the ring has everything else, and closes the shortage.
  const shortOrders = await serveWaitingRings(tx, now);
  const overpaidVnd =
    differenceVnd < 0n ? await overpaid(tx, order, payments) : 0n;
  return {
    orderCode: order.order_code,
    shortOrders,
    refund:
      overpaidVnd > 0n
        ? { cause: 'OVERPAID', amountVnd: overpaidVnd }
        : undefined,
  };
}

/** What was paid beyond the total of the order as it is now; 0 or less when nothing was. */
async function overpaid(
  tx: Transaction,
  order: Locked['order'],
  known: readonly payments[],
): Promise<bigint> {
  return refundableOf(toStored(known)) - (await totalOf(tx, order));
}

async function saveChoice(
  tx: Transaction,
  shortageId: string,
  choice: ShortageChoice,
  now: Date,
): Promise<void> {
  await tx.material_shortages.update({
    where: { id: shortageId },
    data: { customer_choice: choice, chosen_at: now, updated_at: now },
  });
}

/** Which part an entry of the audit log is about. */
function identityOf({ id, itemNo, name, positionCode }: StoredShortage) {
  return {
    shortage_id: id,
    item_no: itemNo,
    part: name,
    ...(positionCode && { position_code: positionCode }),
  };
}
