import { Injectable } from '@nestjs/common';
import { SHIPPER_TRIP_REASONS } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { DELIVERY_PLAN_TRANSACTION } from '../../../shared/deliveries/lock-delivery-plan';
import { completeOrder } from '../../../shared/orders/complete-order';
import { Refusal } from '../../../shared/refusal';
import type { V3Client } from '../../../shared/v3-client';
import { delayMs, type ToldTime } from '../../shared/domain/told-times';
import { minutesLater } from '../../shared/domain/trip-times';
import {
  readDeliveryRecords,
  RECORDS,
} from '../../shared/infrastructure/delivery-records';
import { failOrder } from '../../shared/infrastructure/fail-order';
import { requireReady } from '../../shared/infrastructure/ready-orders';
import { SOON } from '../../shared/infrastructure/told-times';
import type {
  DeliveryResultRepository,
  Failure,
  StopState,
} from '../application/delivery-result.repository';
import {
  isOnTheWay,
  lockOwnStop,
  moveArrivals,
  orderOf,
  requireOwnStop,
  type OwnStopRow,
} from './own-stops';

type Input<K extends keyof DeliveryResultRepository> = Parameters<
  DeliveryResultRepository[K]
>[0];
type Output<K extends keyof DeliveryResultRepository> = ReturnType<
  DeliveryResultRepository[K]
>;

@Injectable()
export class PrismaDeliveryResultRepository implements DeliveryResultRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(deliveryId: string, shipperUserId: string): Promise<StopState> {
    const own = await requireOwnStop(this.prisma, deliveryId, shipperUserId);
    const { orderId, orderCode } = orderOf(own.stop);
    return {
      deliveryId,
      tripId: own.trip.id,
      orderId,
      orderCode,
      isDelivered: own.stop.status === 'DELIVERED',
      isOnTheWay: isOnTheWay(own),
    };
  }

  complete({
    deliveryId,
    shipperUserId,
    warrantyMonths,
    stopMinutes,
    clock,
  }: Input<'complete'>): Output<'complete'> {
    return this.prisma.$transaction(async (tx) => {
      const own = await lockOwnStop(tx, deliveryId, shipperUserId);
      const { stop } = own;
      if (stop.status === 'DELIVERED') return undefined;
      requireOnTheWay(own);
      const { orders: order } = stop;
      await requireReady(tx, [order]);
      const now = clock();
      await tx.deliveries.update({
        where: { id: deliveryId },
        data: { status: 'DELIVERED', delivered_at: now, updated_at: now },
      });
      await recordAudit(tx, {
        actorUserId: shipperUserId,
        action: 'DELIVERY_DELIVERED',
        entityType: 'deliveries',
        entityId: deliveryId,
        changes: { status: [stop.status, 'DELIVERED'] },
      });
      const warrantyUntil = await completeOrder(tx, {
        order,
        warrantyMonths,
        actorUserId: shipperUserId,
        recipientName: order.recipient_name,
        now,
      });
      const told = await moveRest(tx, own, { now, stopMinutes });
      return { order: orderOf(stop), warrantyUntil, told };
    }, DELIVERY_PLAN_TRANSACTION);
  }

  fail({
    deliveryId,
    shipperUserId,
    failure,
    stopMinutes,
    clock,
  }: Input<'fail'>): Output<'fail'> {
    return this.prisma.$transaction(async (tx) => {
      const own = await lockOwnStop(tx, deliveryId, shipperUserId);
      const { stop } = own;
      if (await isSaidBefore(tx, own, failure)) return undefined;
      requireOnTheWay(own);
      const { orders: order } = stop;
      const { result, reason, text, faultParty, note, evidenceAssetId } =
        failure;
      const now = clock();
      await tx.deliveries.update({
        where: { id: deliveryId },
        data: {
          status: result,
          failure_reason: text,
          fault_party: faultParty,
          evidence_asset_id: evidenceAssetId,
          updated_at: now,
        },
      });
      await recordAudit(tx, {
        actorUserId: shipperUserId,
        action: RECORDS.NOT_DELIVERED,
        entityType: 'deliveries',
        entityId: deliveryId,
        changes: {
          status: [stop.status, result],
          reason_code: reason,
          fault_party: [null, faultParty ?? null],
          note,
          evidence_asset_id: evidenceAssetId,
        },
      });
      if (result === 'REJECTED') {
        await failOrder(tx, order, { actorUserId: shipperUserId, now });
      }
      const told = await moveRest(tx, own, { now, stopMinutes });
      return { order: orderOf(stop), told };
    }, DELIVERY_PLAN_TRANSACTION);
  }
}

function requireOnTheWay(own: OwnStopRow): void {
  if (!isOnTheWay(own)) {
    throw new Refusal(SHIPPER_TRIP_REASONS.NOT_ON_THE_WAY);
  }
}

async function isSaidBefore(
  db: V3Client,
  { stop }: OwnStopRow,
  { result, reason, note, evidenceAssetId }: Failure,
): Promise<boolean> {
  if (stop.status !== result) return false;
  const records = await readDeliveryRecords(db, [stop.id]);
  const said = records.get(stop.id)?.failure;
  return (
    said?.reasonCode === reason &&
    said.note === note &&
    said.evidence?.assetId === evidenceAssetId
  );
}

/** This stop is over. When that is late, the ones that are left come later by as much. */
async function moveRest(
  tx: Prisma.TransactionClient,
  { stop, trip }: OwnStopRow,
  { now, stopMinutes }: { readonly now: Date; readonly stopMinutes: number },
): Promise<ToldTime[]> {
  const planned = await plannedArrival(tx, stop);
  const late = delayMs(now, minutesLater(planned, stopMinutes));
  if (!late) return [];
  const rest = await tx.deliveries.findMany({
    where: { trip_id: trip.id, status: 'OUT_FOR_DELIVERY' },
    include: { orders: true },
    orderBy: { stop_no: 'asc' },
  });
  return moveArrivals(tx, rest, late, {
    now,
    actorUserId: trip.shipper_user_id,
  });
}

/** What the shipper said shortly before coming is not the plan: it would hide that the trip is late. */
async function plannedArrival(
  db: V3Client,
  { id, estimated_arrival_at: arrivesAt }: OwnStopRow['stop'],
): Promise<Date> {
  const said = await db.audit_events.findFirst({
    where: {
      action: SOON.action,
      entity_type: SOON.entityType,
      entity_id: id,
    },
    select: { changes: true },
  });
  if (!said) return arrivesAt!;
  const [before, after] = (
    said.changes as { estimated_arrival_at: [string, string] }
  ).estimated_arrival_at;
  return arrivesAt?.toISOString() === after ? new Date(before) : arrivesAt!;
}
