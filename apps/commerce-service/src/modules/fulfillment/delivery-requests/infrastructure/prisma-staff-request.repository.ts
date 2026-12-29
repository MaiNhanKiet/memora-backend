import { Injectable } from '@nestjs/common';
import { DELIVERY_REASONS, DELIVERY_REQUEST_REASONS } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { dayOf, toDateColumn } from '../../../shared/deliveries/delivery-days';
import {
  OPEN_REQUEST,
  rejectRequest,
} from '../../../shared/deliveries/delivery-requests';
import type { RequestRow } from '../../../shared/deliveries/delivery-request-view';
import {
  DELIVERY_PLAN_TRANSACTION,
  lockDeliveryPlan,
} from '../../../shared/deliveries/lock-delivery-plan';
import { Refusal } from '../../../shared/refusal';
import type { RoadPoint } from '../../../shared/roads/road-point';
import {
  openDays,
  pickingRefusal,
  type DeliveryChoice,
} from '../../delivery-booking/domain/delivery-choice';
import {
  fitsIn,
  readOrder,
} from '../../delivery-booking/infrastructure/order-to-deliver';
import { refused } from '../../shared/application/fulfillment-input';
import { fitsAlone } from '../../shared/domain/plan-day';
import {
  readPoint,
  readStops,
} from '../../shared/infrastructure/delivery-stops';
import type {
  ListedRequest,
  RequestFilter,
  StaffRequestRepository,
} from '../application/staff-request.repository';
import { readListed, requireListed } from './listed-requests';
import {
  asAgreed,
  isAccepted,
  isWayFixed,
  lockRequest,
} from './locked-request';

type Propose = StaffRequestRepository['propose'];
type Reject = StaffRequestRepository['reject'];

const {
  ANSWERED,
  DATA_INVALID,
  FEE_LOCKED,
  HOLD_OPEN,
  NOT_FOUND,
  NOT_SUPPORT,
  WAY_TOO_LONG,
} = DELIVERY_REQUEST_REASONS;

@Injectable()
export class PrismaStaffRequestRepository implements StaffRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    { requestType, status }: RequestFilter,
    page: { skip: number; take: number },
  ): Promise<{ items: ListedRequest[]; total: number }> {
    const where = { request_type: requestType, status };
    const [items, total] = await Promise.all([
      readListed(this.prisma, where, page),
      this.prisma.delivery_requests.count({ where }),
    ]);
    return { items, total };
  }

  async points(requestId: string, date: string): Promise<RoadPoint[]> {
    const row = await this.prisma.delivery_requests.findUnique({
      where: { id: requestId },
      include: { orders: true },
    });
    if (!row) throw new Refusal(NOT_FOUND);
    const address = row.delivery_address ?? row.orders.delivery_address;
    const stops = await readStops(this.prisma, {
      from: date,
      to: date,
      exceptOrderId: row.order_id,
    });
    return [
      ...(address ? [readPoint(address)] : []),
      ...stops.map(({ point }) => point),
    ];
  }

  propose({
    requestId,
    choice,
    feeVnd,
    note,
    rules,
    shipperUserIds,
    roads,
    actorUserId,
    clock,
  }: Parameters<Propose>[0]): ReturnType<Propose> {
    return this.prisma.$transaction(async (tx) => {
      const { order, payments, request } = await lockRequest(tx, { requestId });
      await lockDeliveryPlan(tx);
      const now = clock();
      requireAnswerable(request);
      if (isStanding(request, choice, feeVnd, note)) {
        return { item: await requireListed(tx, requestId), isNew: false };
      }
      const isFar = request.delivery_address !== null;
      if (isFar && feeVnd === undefined) {
        throw refused(
          'feeVnd',
          'cần có vì địa chỉ này nằm ngoài bảng phí giao',
          DATA_INVALID,
        );
      }
      const toDeliver = await readOrder(
        tx,
        asAgreed(order, request, feeVnd),
        payments,
      );
      if (toDeliver.deliveries.some(({ status }) => status === 'HOLD')) {
        throw new Refusal(HOLD_OPEN);
      }
      const isOtherWay = isFar || feeVnd !== undefined;
      if (isOtherWay && isWayFixed(payments, toDeliver)) {
        throw new Refusal(FEE_LOCKED);
      }
      const refusal = pickingRefusal(toDeliver, rules, now);
      if (refusal || !toDeliver.point) {
        throw new Refusal(refusal ?? DELIVERY_REASONS.NOT_OPEN);
      }
      const { date, shift } = choice;
      if (!openDays(now, rules).includes(date)) {
        throw new Refusal(DELIVERY_REASONS.DAY_NOT_BOOKABLE);
      }
      const stop = { orderId: order.id, shift, point: toDeliver.point };
      const { stopMinutes } = rules;
      const hasRoom = await fitsIn(tx, {
        stop,
        date,
        stopMinutes,
        shipperUserIds,
        roads,
      });
      if (hasRoom === undefined) return undefined;
      if (!hasRoom) {
        throw new Refusal(
          fitsAlone(stop, { ...roads, stopMinutes })
            ? DELIVERY_REASONS.DAY_FULL
            : WAY_TOO_LONG,
        );
      }

      const deliveryId = await saveOffer(tx, request, choice, now);
      await tx.delivery_requests.update({
        where: { id: requestId },
        data: {
          status: 'PROPOSED',
          delivery_id: deliveryId,
          proposed_fee_vnd: feeVnd ?? null,
          reply_note: note ?? null,
          replied_by_user_id: actorUserId,
          replied_at: now,
          updated_at: now,
        },
      });
      const before = request.deliveries;
      await recordAudit(tx, {
        actorUserId,
        action: 'DELIVERY_PROPOSED',
        entityType: 'delivery_requests',
        entityId: requestId,
        changes: {
          status: [request.status, 'PROPOSED'],
          delivery_date: [before ? dayOf(before.delivery_date) : null, date],
          shift: [before?.shift ?? null, shift],
          proposed_fee_vnd: [
            request.proposed_fee_vnd?.toString() ?? null,
            feeVnd?.toString() ?? null,
          ],
        },
      });
      return { item: await requireListed(tx, requestId), isNew: true };
    }, DELIVERY_PLAN_TRANSACTION);
  }

  reject({
    requestId,
    replyNote,
    actorUserId,
    clock,
  }: Parameters<Reject>[0]): ReturnType<Reject> {
    return this.prisma.$transaction(async (tx) => {
      const { request } = await lockRequest(tx, { requestId });
      const isSaid =
        request.request_type === 'SUPPORT' &&
        request.status === 'REJECTED' &&
        request.replied_by_user_id !== null &&
        request.reply_note === replyNote;
      if (!isSaid) {
        requireAnswerable(request);
        await rejectRequest(tx, request, {
          replyNote,
          repliedBy: actorUserId,
          now: clock(),
        });
      }
      return { item: await requireListed(tx, requestId), isNew: !isSaid };
    });
  }
}

/** By a person of the store, on its own. The hold of the customer is never ended for them. */
function requireAnswerable(request: RequestRow): void {
  if (request.request_type !== 'SUPPORT') throw new Refusal(NOT_SUPPORT);
  if (isAccepted(request) && request.status === 'PROPOSED') {
    throw new Refusal(HOLD_OPEN);
  }
  if (!OPEN_REQUEST.includes(request.status)) throw new Refusal(ANSWERED);
}

function isStanding(
  { status, deliveries: offered, proposed_fee_vnd, reply_note }: RequestRow,
  { date, shift }: DeliveryChoice,
  feeVnd: bigint | undefined,
  note: string | undefined,
): boolean {
  return (
    status === 'PROPOSED' &&
    offered !== null &&
    dayOf(offered.delivery_date) === date &&
    offered.shift === shift &&
    proposed_fee_vnd === (feeVnd ?? null) &&
    reply_note === (note ?? null)
  );
}

/** One offer for an order (UNIQUE): the row of an earlier one gets the new day. */
async function saveOffer(
  tx: Prisma.TransactionClient,
  { order_id, deliveries: before }: RequestRow,
  { date, shift }: DeliveryChoice,
  now: Date,
): Promise<string> {
  const day = { delivery_date: toDateColumn(date), shift, updated_at: now };
  if (before) {
    await tx.deliveries.update({ where: { id: before.id }, data: day });
    return before.id;
  }
  const { id } = await tx.deliveries.create({
    data: { ...day, order_id, status: 'PROPOSED', created_at: now },
  });
  return id;
}
