import type { ErrorReason } from '@app/common';
import { ORDER_REASONS, type IssuedPartDecision } from '@app/contracts';
import type {
  orders,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import type { ShortenedTrip } from '../../../shared/deliveries/close-gap';
import { withdrawRequest } from '../../../shared/deliveries/delivery-requests';
import { readLostParcels } from '../../../shared/deliveries/lost-parcels';
import {
  endDeliveries,
  lockBooking,
} from '../../../shared/deliveries/settle-hold';
import {
  endProduction,
  type EndedWork,
} from '../../../shared/ring-production/end-production';
import {
  lockStock,
  releaseStock,
  serveWaitingRings,
} from '../../../shared/stock-levels/hold-stock';
import {
  issuedPartsOf,
  returnedParts,
  undecidedParts,
} from '../../../shared/stock-levels/issued-parts';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';
import { refundableOf } from '../domain/refundable';
import { openRefund, toStored } from './open-refund';
import { depositKeepableFrom } from './unclaimed-order';

/** The deposit is paid and the order is not received yet. */
const CANCELLABLE: ReadonlySet<string> = new Set([
  'PROCESSING',
  'READY_FOR_FULFILLMENT',
  'DELIVERY_FAILED',
]);

export interface PaidOrderCancel {
  readonly reason: string;
  readonly actorUserId: string;
  /** Absent: everything that can go back. */
  readonly refundVnd?: bigint;
  /** The customer agreed to get less than everything. */
  readonly customerAgreed?: boolean;
  /** What happens to every part a Jeweler has. LATER: a Manager says it part by part afterwards. */
  readonly issuedParts: readonly IssuedPartDecision[] | 'LATER';
  readonly now: Date;
}

export interface CancelledPaidOrder {
  /** What the customer had paid, without what went back before. */
  readonly paidVnd: bigint;
  readonly refundVnd: bigint;
  /** Nobody came for the rings, so this much of the deposit stays with the store. */
  readonly keptDepositVnd?: bigint;
  /** Orders that miss a part since the stock of this one was given out. */
  readonly shortOrders: readonly ShortOrder[];
  readonly endedWork: readonly EndedWork[];
  /** The delivery of the order was on it. */
  readonly shortenedTrip?: ShortenedTrip;
}

/** `details`: with CANCEL_NEEDS_PARTS_DECISION. */
export interface CancelRefused {
  readonly refused: string;
  readonly details?: readonly ErrorReason[];
}

/**
 * The only way to end an order after its deposit. `locked` is what `lockOrder` gave. Gives the code of
 * ORDER_REASONS that forbids it; nothing is written then. BALANCE_CHANGED: a QR of the balance is open, so
 * it has to be closed at PayOS first.
 *
 * With a refund the order waits as REFUND_PENDING until the money is back. The rings keep the state
 * they are in and their designs stay ORDERED.
 */
export async function cancelPaidOrder(
  tx: Prisma.TransactionClient,
  { order, payments: known }: { order: orders; payments: payments[] },
  {
    reason,
    actorUserId,
    refundVnd,
    customerAgreed,
    issuedParts,
    now,
  }: PaidOrderCancel,
): Promise<CancelledPaidOrder | CancelRefused> {
  if (!CANCELLABLE.has(order.status)) {
    return { refused: ORDER_REASONS.CANCEL_NOT_POSSIBLE };
  }
  const stored = toStored(known);
  const isRefunding = stored.some(
    ({ type, status }) => type === 'REFUND' && status === 'PENDING',
  );
  if (isRefunding) return { refused: ORDER_REASONS.REFUND_OPEN };
  const paidVnd = refundableOf(stored);
  const amountVnd = refundVnd ?? paidVnd;
  const keptVnd = paidVnd - amountVnd;
  const isUnclaimed =
    keptVnd > 0n &&
    !customerAgreed &&
    keptVnd <= depositOf(stored) &&
    isPast(await depositKeepableFrom(tx, order.id), now);
  if (keptVnd > 0n && !customerAgreed && !isUnclaimed) {
    return { refused: ORDER_REASONS.CANCEL_NEEDS_CUSTOMER_AGREEMENT };
  }
  if (amountVnd > paidVnd) return { refused: ORDER_REASONS.REFUND_TOO_MUCH };
  // Before the stock, which everybody needs: planning a full day takes a while. With a shortage the stock is
  // locked already, but then the rings are not made yet and there is no booking to wait for.
  await lockBooking(tx, order.id);
  const onTheWay = await tx.deliveries.findFirst({
    where: { order_id: order.id, status: 'OUT_FOR_DELIVERY' },
    select: { id: true },
  });
  if (onTheWay) return { refused: ORDER_REASONS.CANCEL_NOT_POSSIBLE };
  await lockStock(tx);
  const issued = await issuedPartsOf(tx, order.id);
  const details =
    issuedParts === 'LATER' ? [] : undecidedParts(issued, issuedParts);
  if (details.length === 0 && issuedParts !== 'LATER') {
    const isLost = await isParcelLost(tx, order);
    if (isLost) details.push(...returnedParts(issued, issuedParts));
  }
  if (details.length > 0) {
    return { refused: ORDER_REASONS.CANCEL_NEEDS_PARTS_DECISION, details };
  }
  // The last question: closing a QR for a cancel that is refused anyway helps nobody.
  const isAskedFor = stored.some(
    ({ type, status }) => type === 'BALANCE' && status === 'PENDING',
  );
  if (isAskedFor) return { refused: ORDER_REASONS.BALANCE_CHANGED };
  if (amountVnd > 0n) {
    const refund = await openRefund(tx, {
      orderId: order.id,
      payments: known,
      amountVnd,
      reason,
      actorUserId,
      sourcePaymentId: stored.find(
        ({ type, status }) => type === 'DEPOSIT' && status === 'SUCCEEDED',
      )?.id,
      now,
    });
    if ('refused' in refund) return refund;
  }
  const { count: endedDays, shortenedTrip } = await endDeliveries(tx, {
    orderId: order.id,
    statuses: ['PROPOSED', 'HOLD', 'BOOKED'],
    now,
  });
  await withdrawRequest(tx, { orderId: order.id, now, actorUserId });
  const status = amountVnd > 0n ? 'REFUND_PENDING' : 'CANCELLED';
  await tx.orders.update({
    where: { id: order.id },
    data: { status, cancel_reason: reason, updated_at: now },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'ORDER_CANCELLED',
    entityType: 'orders',
    entityId: order.id,
    changes: {
      status: [order.status, status],
      cancel_reason: [order.cancel_reason, reason],
      refund_vnd: [null, Number(amountVnd)],
      ...(amountVnd < paidVnd && {
        paid_vnd: [null, Number(paidVnd)],
        [isUnclaimed ? 'unclaimed' : 'customer_agreed']: [null, true],
      }),
      ...(endedDays > 0 && { ended_deliveries: [null, endedDays] }),
    },
  });
  const endedWork = await endProduction(tx, {
    orderId: order.id,
    issued,
    decisions: issuedParts,
    reason,
    actorUserId,
    now,
  });
  await releaseStock(tx, order.id, now);
  // The order is not PROCESSING any more, so this closes its shortages too.
  const shortOrders = await serveWaitingRings(tx, now);
  return {
    paidVnd,
    refundVnd: amountVnd,
    ...(isUnclaimed && { keptDepositVnd: keptVnd }),
    shortOrders,
    endedWork,
    shortenedTrip,
  };
}

function depositOf(payments: ReturnType<typeof toStored>): bigint {
  return payments.reduce(
    (sum, { type, status, amountVnd }) =>
      type === 'DEPOSIT' && status === 'SUCCEEDED' ? sum + amountVnd : sum,
    0n,
  );
}

function isPast(from: Date | undefined, now: Date): boolean {
  return from !== undefined && from <= now;
}

/** The rings the parts are in are lost. Once they are made again the order is not DELIVERY_FAILED. */
async function isParcelLost(
  tx: Prisma.TransactionClient,
  order: orders,
): Promise<boolean> {
  if (order.status !== 'DELIVERY_FAILED') return false;
  const last = await tx.deliveries.findFirst({
    where: { order_id: order.id, status: { in: ['FAILED', 'REJECTED'] } },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });
  return (await readLostParcels(tx, last ? [last.id] : [])).size > 0;
}
