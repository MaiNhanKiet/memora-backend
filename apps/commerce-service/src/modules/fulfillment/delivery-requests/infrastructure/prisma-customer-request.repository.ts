import { Injectable } from '@nestjs/common';
import {
  DELIVERY_REASONS,
  DELIVERY_REQUEST_REASONS,
  ORDER_REASONS,
  type DeliveryRequest,
  type DeliveryShift,
} from '@app/contracts';
import type { orders, Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf } from '../../../shared/deliveries/delivery-days';
import {
  confirmRequest,
  OPEN_REQUEST,
  rejectRequest,
  REQUEST_ENDS,
  withdrawRequest,
} from '../../../shared/deliveries/delivery-requests';
import {
  toDeliveryRequest,
  WITH_DELIVERY,
  type RequestRow,
} from '../../../shared/deliveries/delivery-request-view';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { sameDayRefusal } from '../../../shared/deliveries/same-day';
import {
  endDeliveries,
  type BookedDay,
} from '../../../shared/deliveries/settle-hold';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import { vietnamDate } from '../../../shared/vietnam-day';
import {
  holdEnd,
  openDays,
  pickingRefusal,
  type OrderToDeliver,
} from '../../delivery-booking/domain/delivery-choice';
import {
  fitsIn,
  readOrder,
} from '../../delivery-booking/infrastructure/order-to-deliver';
import { shippersOn } from '../../shared/domain/work-schedule';
import {
  readPoint,
  readStops,
} from '../../shared/infrastructure/delivery-stops';
import { readSchedules } from '../../shared/infrastructure/work-schedules';
import type {
  AcceptedDay,
  CustomerRequestRepository,
  OfferedDay,
  OwnRequest,
} from '../application/customer-request.repository';
import {
  asAgreed,
  isAccepted,
  isWayFixed,
  lockRequest,
  toDeliveredOrder,
  type LockedRequest,
} from './locked-request';

type Create = CustomerRequestRepository['create'];
type Accept = CustomerRequestRepository['accept'];

const { ANSWERED, NOT_PROPOSED } = DELIVERY_REQUEST_REASONS;

@Injectable()
export class PrismaCustomerRequestRepository implements CustomerRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  async isOwn(orderId: string, customerId: string): Promise<boolean> {
    const order = await this.prisma.orders.findFirst({
      where: { id: orderId, customer_id: customerId },
      select: { id: true },
    });
    return order !== null;
  }

  create(input: Parameters<Create>[0]): ReturnType<Create> {
    const { orderId, customerId, requestType, customerNote, address } = input;
    return this.prisma.$transaction(async (tx) => {
      const own = { id: orderId, customer_id: customerId };
      if (!(await tx.orders.findFirst({ where: own }))) {
        throw new Refusal(ORDER_REASONS.NOT_FOUND);
      }
      const { order, payments } = await lockOrder(tx, orderId);
      const now = input.clock();
      const open = await tx.delivery_requests.findFirst({
        where: { order_id: orderId, status: { in: OPEN_REQUEST } },
        include: WITH_DELIVERY,
      });
      if (open && open.request_type !== requestType) {
        throw new Refusal(DELIVERY_REQUEST_REASONS.OPEN);
      }
      const answer = (request: RequestRow, isNew: boolean) => ({
        request: toDeliveryRequest(request, order.delivery_fee_vnd),
        order: toDeliveredOrder(order),
        isNew,
      });
      if (open) return answer(open, false);

      const asked = address && { ...address };
      if (requestType === 'SAME_DAY') {
        await requireSameDay(
          tx,
          await readOrder(tx, order, payments),
          input,
          now,
        );
      } else {
        const wanted = asAgreed(
          order,
          { delivery_address: asked ?? null },
          undefined,
        );
        const toDeliver = await readOrder(tx, wanted, payments);
        if (asked && isWayFixed(payments, toDeliver)) {
          throw new Refusal(DELIVERY_REQUEST_REASONS.FEE_LOCKED);
        }
        requirePicking(toDeliver, input.rules, now);
      }
      const request = await tx.delivery_requests.create({
        data: {
          order_id: orderId,
          request_type: requestType,
          customer_note: customerNote,
          delivery_address: asked,
          created_at: now,
          updated_at: now,
        },
        include: WITH_DELIVERY,
      });
      await recordAudit(tx, {
        actorUserId: customerId,
        action: 'DELIVERY_REQUESTED',
        entityType: 'delivery_requests',
        entityId: request.id,
        changes: {
          status: [null, 'PENDING'],
          request_type: requestType,
          ...(asked && { delivery_address: [order.delivery_address, asked] }),
        },
      });
      return answer(request, true);
    });
  }

  withdraw(own: OwnRequest): Promise<DeliveryRequest> {
    return this.change(own, async (tx, { request, order }, now) => {
      if (request.status === 'CANCELLED') return;
      requireOpen(request);
      await withdrawRequest(tx, {
        orderId: order.id,
        now,
        actorUserId: own.customerId,
      });
    });
  }

  decline(own: OwnRequest): Promise<DeliveryRequest> {
    return this.change(own, async (tx, { request }, now) => {
      const isDeclined =
        request.status === 'REJECTED' &&
        request.reply_note === REQUEST_ENDS.DECLINED;
      if (isDeclined) return;
      if (request.status === 'PENDING') throw new Refusal(NOT_PROPOSED);
      requireOpen(request);
      await rejectRequest(tx, request, {
        replyNote: REQUEST_ENDS.DECLINED,
        actorUserId: own.customerId,
        now,
      });
    });
  }

  async offer({
    orderId,
    requestId,
    customerId,
  }: Parameters<CustomerRequestRepository['offer']>[0]): Promise<
    OfferedDay | undefined
  > {
    const row = await this.prisma.delivery_requests.findFirst({
      where: {
        id: requestId,
        order_id: orderId,
        orders: { customer_id: customerId },
      },
      include: { ...WITH_DELIVERY, orders: true },
    });
    if (!row) throw new Refusal(DELIVERY_REQUEST_REASONS.NOT_FOUND);
    const address = row.delivery_address ?? row.orders.delivery_address;
    if (row.deliveries?.status !== 'PROPOSED' || !address) return undefined;
    const date = dayOf(row.deliveries.delivery_date);
    const stops = await readStops(this.prisma, {
      from: date,
      to: date,
      exceptOrderId: orderId,
    });
    const balance = await this.prisma.payments.findFirst({
      where: { order_id: orderId, payment_type: 'BALANCE', status: 'PENDING' },
    });
    return {
      points: [readPoint(address), ...stops.map(({ point }) => point)],
      openBalance:
        balance?.request_code != null
          ? {
              orderId,
              paymentId: balance.id,
              requestCode: balance.request_code.toString(),
            }
          : undefined,
    };
  }

  accept({
    rules,
    shipperUserIds,
    roads,
    ...own
  }: Parameters<Accept>[0]): ReturnType<Accept> {
    return this.prisma.$transaction(async (tx) => {
      const { order, payments, request } = await lockRequest(tx, own);
      await lockDeliveryPlan(tx);
      const now = own.clock();
      if (request.status === 'CONFIRMED' || isAccepted(request)) {
        return answerOf(tx, request.id, order);
      }
      if (request.status === 'PENDING') throw new Refusal(NOT_PROPOSED);
      requireOpen(request);
      const { deliveries: offered } = request;
      if (!offered) throw new Refusal(ANSWERED);
      const isAskedFor = payments.some(
        ({ payment_type, status }) =>
          payment_type === 'BALANCE' && status === 'PENDING',
      );
      if (isAskedFor) return undefined;

      const agreed = asAgreed(order, request, request.proposed_fee_vnd);
      const toDeliver = await readOrder(tx, agreed, payments);
      const isOtherWay =
        request.delivery_address !== null ||
        agreed.delivery_fee_vnd !== order.delivery_fee_vnd;
      if (isOtherWay && isWayFixed(payments, toDeliver)) {
        throw new Refusal(DELIVERY_REQUEST_REASONS.ALREADY_PAID);
      }
      const point = requirePicking(toDeliver, rules, now);
      const date = dayOf(offered.delivery_date);
      const shift = offered.shift as DeliveryShift;
      const tooLate = async (refusal: string, replyNote: string) => {
        await rejectRequest(tx, request, {
          replyNote,
          actorUserId: own.customerId,
          now,
        });
        return { ...(await answerOf(tx, request.id, order)), refusal };
      };
      if (!openDays(now, rules).includes(date)) {
        const { DAY_NOT_BOOKABLE } = DELIVERY_REASONS;
        return tooLate(DAY_NOT_BOOKABLE, REQUEST_ENDS.DAY_CLOSED);
      }
      const hasRoom = await fitsIn(tx, {
        stop: { orderId: order.id, shift, point },
        date,
        stopMinutes: rules.stopMinutes,
        shipperUserIds,
        roads,
      });
      if (hasRoom === undefined) return undefined;
      if (!hasRoom) {
        return tooLate(DELIVERY_REASONS.DAY_FULL, REQUEST_ENDS.NO_ROOM);
      }

      if (isOtherWay) await changeWay(tx, order, agreed, own.customerId, now);
      const holdExpiresAt = toDeliver.isPaidInFull
        ? undefined
        : holdEnd(toDeliver, date, rules, now);
      // One booking for an order (UNIQUE), so the earlier one goes first.
      if (!holdExpiresAt) {
        await endDeliveries(tx, {
          orderId: order.id,
          statuses: ['BOOKED'],
          now,
        });
      }
      const status = holdExpiresAt ? 'HOLD' : 'BOOKED';
      await tx.deliveries.update({
        where: { id: offered.id },
        data: { status, hold_expires_at: holdExpiresAt, updated_at: now },
      });
      await recordAudit(tx, {
        actorUserId: own.customerId,
        action: holdExpiresAt ? 'DELIVERY_HELD' : 'DELIVERY_BOOKED',
        entityType: 'deliveries',
        entityId: offered.id,
        changes: {
          status: ['PROPOSED', status],
          delivery_date: [null, date],
          shift: [null, shift],
        },
      });
      if (holdExpiresAt) return answerOf(tx, request.id, agreed);
      await confirmRequest(tx, request, {
        deliveryId: offered.id,
        actorUserId: own.customerId,
        now,
      });
      const booked: BookedDay = {
        deliveryId: offered.id,
        deliveryDate: date,
        shift,
      };
      return { ...(await answerOf(tx, request.id, agreed)), booked };
    }, DELIVERY_PLAN_TRANSACTION);
  }

  private change(
    own: OwnRequest,
    work: (
      tx: Prisma.TransactionClient,
      locked: LockedRequest,
      now: Date,
    ) => Promise<void>,
  ): Promise<DeliveryRequest> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await lockRequest(tx, own);
      await work(tx, locked, own.clock());
      const { request } = await answerOf(tx, own.requestId, locked.order);
      return request;
    });
  }
}

/** Not answered, and not a day that the customer took already. */
function requireOpen(request: RequestRow): void {
  if (!OPEN_REQUEST.includes(request.status) || isAccepted(request)) {
    throw new Refusal(ANSWERED);
  }
}

function requirePicking(
  order: OrderToDeliver,
  rules: Parameters<typeof pickingRefusal>[1],
  now: Date,
): NonNullable<OrderToDeliver['point']> {
  const refusal = pickingRefusal(order, rules, now);
  if (refusal || !order.point) {
    throw new Refusal(refusal ?? DELIVERY_REASONS.NOT_OPEN);
  }
  return order.point;
}

/** Room is not promised: the store looks at all requests of the day together. */
async function requireSameDay(
  tx: Prisma.TransactionClient,
  order: OrderToDeliver,
  { sameDayRules, shipperUserIds }: Parameters<Create>[0],
  now: Date,
): Promise<void> {
  if (!order.isOpen) throw new Refusal(DELIVERY_REASONS.NOT_OPEN);
  const booking = await tx.deliveries.findFirst({
    where: { order_id: order.id, status: 'BOOKED' },
    include: { delivery_trips: { select: { status: true } } },
  });
  const refusal = sameDayRefusal(
    {
      isPaid: order.isPaidInFull,
      booking: booking
        ? {
            date: dayOf(booking.delivery_date),
            isPublished: booking.delivery_trips?.status === 'PUBLISHED',
          }
        : undefined,
    },
    sameDayRules,
    now,
  );
  if (refusal) throw new Refusal(refusal);
  const today = vietnamDate(now);
  const schedules = await readSchedules(tx, shipperUserIds, today);
  // Nobody works, or everybody who does has a trip that does not change any more.
  if (!shippersOn(schedules, shipperUserIds, today).AFTERNOON) {
    throw new Refusal(DELIVERY_REQUEST_REASONS.SAME_DAY_CLOSED);
  }
}

/** As O8 does it: the old values are in the audit log. */
async function changeWay(
  tx: Prisma.TransactionClient,
  before: orders,
  after: orders,
  customerId: string,
  now: Date,
): Promise<void> {
  const { fulfillment_method, delivery_address, delivery_fee_vnd } = after;
  // DELIVERY, so there is one.
  const address = delivery_address as Prisma.InputJsonObject;
  await tx.orders.update({
    where: { id: before.id },
    data: {
      fulfillment_method,
      delivery_address: address,
      delivery_fee_vnd,
      updated_at: now,
    },
  });
  await recordAudit(tx, {
    actorUserId: customerId,
    action: 'ORDER_FULFILLMENT_CHANGED',
    entityType: 'orders',
    entityId: before.id,
    changes: {
      fulfillment_method: [before.fulfillment_method, fulfillment_method],
      delivery_address: [before.delivery_address, address],
      delivery_fee_vnd: [
        Number(before.delivery_fee_vnd),
        Number(delivery_fee_vnd),
      ],
    },
  });
}

async function answerOf(
  tx: Prisma.TransactionClient,
  requestId: string,
  order: orders,
): Promise<AcceptedDay> {
  const request = await tx.delivery_requests.findUniqueOrThrow({
    where: { id: requestId },
    include: WITH_DELIVERY,
  });
  return {
    request: toDeliveryRequest(request, order.delivery_fee_vnd),
    order: toDeliveredOrder(order),
  };
}
