import { Injectable } from '@nestjs/common';
import type {
  FulfillmentMethod,
  OrderActionCounts,
  OrderStageCounts,
  OrderStatus,
  OrderTimelineCode,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  PARCEL_SETTLED,
  readLostParcels,
} from '../../../shared/deliveries/lost-parcels';
import { daysCancelledByStore } from '../../../shared/deliveries/store-cancellations';
import { RING_IS_READY } from '../../../shared/ring-readiness/ring-readiness';
import { MISSING_STOCK } from '../../../shared/stock-levels/hold-stock';
import {
  deliveryProgress,
  isFetchable,
} from '../../shared/domain/delivery-progress';
import { paidOf, type StoredDelivery } from '../../shared/domain/stored-order';
import { toStored } from '../../shared/infrastructure/open-refund';
import { storedDeliveries } from '../../shared/infrastructure/stored-deliveries';
import {
  isCollected,
  WAITS_FOR_CUSTOMER,
} from '../../shared/infrastructure/waits-for-customer';
import type {
  ListedOrder,
  OrderFilter,
  OrderQueries,
  RecordedEvent,
  WaitFilter,
} from '../application/order-queries.port';
import type { TimelineStep } from '../domain/order-timeline';

/** Conditions on an order `o`. The numbers of the staff and their lists use the same ones. */
const WAITS_FOR_STOCK = Prisma.sql`(
  o.status = 'PROCESSING' AND EXISTS (
    SELECT 1 FROM ordering.ring_items r
    JOIN ordering.ring_item_components c ON c.ring_item_id = r.id
    WHERE r.order_id = o.id AND ${MISSING_STOCK}))`;

const WAITS_FOR_FINGERPRINT = Prisma.sql`(
  o.status = 'PROCESSING' AND EXISTS (
    SELECT 1 FROM ordering.ring_items r
    JOIN personalization.ring_engravings e ON e.ring_item_id = r.id
    WHERE r.order_id = o.id
      AND e.engraving_type = 'FINGERPRINT' AND e.engraving_source_id IS NULL))`;

/** The same as `canConfirm` of the order: once for a ring, so not while a print of it is missing. */
const HAS_ENGRAVING_TO_CONFIRM = Prisma.sql`(
  o.status = 'PROCESSING' AND EXISTS (
    SELECT 1 FROM ordering.ring_items r
    JOIN personalization.ring_engravings e ON e.ring_item_id = r.id
    WHERE r.order_id = o.id
    GROUP BY r.id
    HAVING bool_or(e.status <> 'CONFIRMED')
      AND NOT bool_or(e.engraving_type = 'FINGERPRINT' AND e.engraving_source_id IS NULL)))`;

/** Answered by the Manager, not chosen by the customer. */
const HAS_SHORTAGE_TO_DECIDE = Prisma.sql`(
  o.status = 'PROCESSING' AND EXISTS (
    SELECT 1 FROM ordering.ring_items r
    JOIN ordering.ring_item_components c ON c.ring_item_id = r.id
    JOIN ordering.material_shortages s ON s.ring_item_component_id = c.id
    WHERE r.order_id = o.id AND s.closed_at IS NULL AND s.customer_choice IS NULL
      AND (s.unavailable OR s.expected_at IS NOT NULL)))`;

const READY_TO_ASSIGN = Prisma.sql`(
  o.status = 'PROCESSING' AND EXISTS (
    SELECT 1 FROM ordering.ring_items r
    WHERE r.order_id = o.id AND ${RING_IS_READY}))`;

interface ListedRow {
  id: string;
  order_code: string;
  status: string;
  fulfillment_method: string;
  recipient_name: string;
  recipient_phone: string | null;
  created_at: Date;
  ring_count: number;
  first_ring_name: string | null;
  total_vnd: bigint;
  deposit_expires_at: Date | null;
  waiting_for_stock: boolean;
  waiting_for_fingerprint: boolean;
  has_engraving_to_confirm: boolean;
  has_shortage_to_decide: boolean;
}

@Injectable()
export class PrismaOrderQueries implements OrderQueries {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    filter: OrderFilter,
    { skip, take }: { skip: number; take: number },
  ): Promise<{ items: ListedOrder[]; total: number }> {
    const where = toWhere(filter);
    const [rows, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<ListedRow[]>`
        SELECT o.id, o.order_code, o.status, o.fulfillment_method,
          o.recipient_name, o.recipient_phone, o.created_at,
          rings.ring_count, rings.first_ring_name,
          (rings.total_vnd + o.delivery_fee_vnd + o.extra_fee_vnd)::bigint AS total_vnd,
          (SELECT p.expires_at FROM ordering.payments p
            WHERE p.order_id = o.id AND p.payment_type = 'DEPOSIT' AND p.status = 'PENDING'
          ) AS deposit_expires_at,
          ${WAITS_FOR_STOCK} AS waiting_for_stock,
          ${WAITS_FOR_FINGERPRINT} AS waiting_for_fingerprint,
          ${HAS_ENGRAVING_TO_CONFIRM} AS has_engraving_to_confirm,
          ${HAS_SHORTAGE_TO_DECIDE} AS has_shortage_to_decide
        FROM ordering.orders o
        CROSS JOIN LATERAL (
          SELECT count(*)::int AS ring_count,
            coalesce(sum(r.price_vnd), 0) AS total_vnd,
            (array_agg(r.design_snapshot->>'template' ORDER BY r.item_no))[1] AS first_ring_name
          FROM ordering.ring_items r WHERE r.order_id = o.id
        ) AS rings
        WHERE ${where}
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total FROM ordering.orders o WHERE ${where}`,
    ]);
    const readyIds = rows
      .filter(({ status }) => status === 'READY_FOR_FULFILLMENT')
      .map(({ id }) => id);
    const [payments, deliveries, cancelledDays] = await Promise.all([
      this.prisma.payments.findMany({ where: { order_id: { in: readyIds } } }),
      storedDeliveries(this.prisma, readyIds),
      daysCancelledByStore(this.prisma, readyIds),
    ]);
    const items = rows.map((row) => ({
      ...toListed(row),
      paidVnd: paidOf({
        payments: toStored(
          payments.filter(({ order_id }) => order_id === row.id),
        ),
      }),
      delivery: deliveryProgress(deliveries.get(row.id) ?? []),
      isFetchable: isFetchable({
        deliveries: deliveries.get(row.id) ?? [],
        dayCancelledByStore: cancelledDays.get(row.id),
      }),
      booked: bookedOf(deliveries.get(row.id) ?? []),
    }));
    return { items, total };
  }

  async stageCounts(): Promise<Required<OrderStageCounts>> {
    const rows = await this.prisma.orders.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
    const countOf = (status: OrderStatus) =>
      rows.find((row) => row.status === status)?._count._all ?? 0;
    return {
      pendingDeposit: countOf('PENDING_DEPOSIT'),
      processing: countOf('PROCESSING'),
      readyForFulfillment: countOf('READY_FOR_FULFILLMENT'),
      deliveryFailed: countOf('DELIVERY_FAILED'),
      refundPending: countOf('REFUND_PENDING'),
      completed: countOf('COMPLETED'),
      cancelled: countOf('CANCELLED'),
    };
  }

  async actionCounts(): Promise<Required<OrderActionCounts>> {
    const [counts] = await this.prisma.$queryRaw<[Required<OrderActionCounts>]>`
      SELECT
        count(*) FILTER (WHERE ${WAITS_FOR_STOCK})::int AS "waitingForStock",
        count(*) FILTER (WHERE ${WAITS_FOR_FINGERPRINT})::int AS "waitingForFingerprint",
        count(*) FILTER (WHERE ${READY_TO_ASSIGN})::int AS "readyToAssign",
        count(*) FILTER (WHERE o.status = 'REFUND_PENDING')::int AS "refundPending"
      FROM ordering.orders o
      WHERE o.status IN ('PROCESSING', 'REFUND_PENDING')`;
    return counts;
  }

  /** A parcel that was written off is told with its order. Its other rows belong to the trips. */
  async events(orderId: string): Promise<RecordedEvent[]> {
    const deliveries = await this.prisma.deliveries.findMany({
      where: { order_id: orderId, returned_at: { not: null } },
      select: { id: true },
    });
    const lost = await readLostParcels(
      this.prisma,
      deliveries.map(({ id }) => id),
    );
    const rows = await this.prisma.audit_events.findMany({
      where: {
        OR: [
          { entity_type: 'orders', entity_id: orderId },
          {
            entity_type: 'deliveries',
            entity_id: { in: [...lost] },
            action: PARCEL_SETTLED,
          },
        ],
      },
      include: { users: { select: { id: true, full_name: true } } },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    return rows.map(({ id, action, created_at, users, changes }) => ({
      id,
      action,
      at: created_at,
      actor: users
        ? { userId: users.id, fullName: users.full_name }
        : undefined,
      changes: changes ?? undefined,
    }));
  }

  async deliverySteps(orderId: string): Promise<TimelineStep[]> {
    const rows = await this.prisma.deliveries.findMany({
      where: { order_id: orderId },
      select: {
        id: true,
        delivered_at: true,
        returned_at: true,
        delivery_trips: { select: { started_at: true } },
      },
    });
    const lost = await readLostParcels(
      this.prisma,
      rows.filter((row) => row.returned_at).map(({ id }) => id),
    );
    const written = await this.prisma.audit_events.findMany({
      where: {
        entity_type: 'deliveries',
        entity_id: { in: rows.map(({ id }) => id) },
        action: { in: [...WRITTEN_STEPS.keys()] },
      },
      select: { action: true, created_at: true },
    });
    const requests = await this.prisma.delivery_requests.findMany({
      where: { order_id: orderId },
      select: { created_at: true, replied_at: true },
    });
    const step = (code?: OrderTimelineCode, at?: Date | null) =>
      code && at ? [{ code, at }] : [];
    return [
      ...requests.flatMap((row) => [
        ...step('DELIVERY_REQUESTED', row.created_at),
        ...step('DELIVERY_REQUEST_ANSWERED', row.replied_at),
      ]),
      ...written.flatMap((row) =>
        step(WRITTEN_STEPS.get(row.action), row.created_at),
      ),
      ...rows.flatMap((row) => [
        ...step('OUT_FOR_DELIVERY', row.delivery_trips?.started_at),
        ...step('DELIVERED', row.delivered_at),
        ...step(
          lost.has(row.id) ? 'PARCEL_LOST' : 'BACK_AT_STORE',
          row.returned_at,
        ),
      ]),
    ];
  }
}

/** Steps of a delivery that only the audit log has a time of. */
const WRITTEN_STEPS: ReadonlyMap<string, OrderTimelineCode> = new Map([
  ['DELIVERY_BOOKED', 'DELIVERY_BOOKED'],
  ['DELIVERY_NOT_DELIVERED', 'DELIVERY_FAILED'],
]);

function bookedOf(
  deliveries: readonly StoredDelivery[],
): ListedOrder['booked'] {
  const booked = deliveries.find(
    ({ status }) => status === 'BOOKED' || status === 'OUT_FOR_DELIVERY',
  );
  return booked && { date: booked.deliveryDate, shift: booked.shift };
}

function toWhere({
  customerId,
  status,
  search,
  waiting,
}: OrderFilter): Prisma.Sql {
  const conditions = [Prisma.sql`TRUE`];
  if (customerId) {
    conditions.push(Prisma.sql`o.customer_id = ${customerId}::uuid`);
  }
  if (status) conditions.push(Prisma.sql`o.status = ${status}`);
  if (search) {
    // `%` and `_` are letters like any other here.
    const text = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(Prisma.sql`(
      o.order_code ILIKE ${text} OR o.recipient_name ILIKE ${text}
      OR o.recipient_phone ILIKE ${text})`);
  }
  if (waiting) conditions.push(waitsFor(waiting));
  return Prisma.join(conditions, ' AND ');
}

function waitsFor(waiting: WaitFilter): Prisma.Sql {
  switch (waiting.for) {
    case 'STOCK':
      return WAITS_FOR_STOCK;
    case 'FINGERPRINT':
      return WAITS_FOR_FINGERPRINT;
    case 'PICKUP':
      return Prisma.sql`(${WAITS_FOR_CUSTOMER} AND ${isCollected(waiting.maxFailures)})`;
    case 'DELIVERY_DATE':
      return Prisma.sql`(${WAITS_FOR_CUSTOMER} AND NOT ${isCollected(waiting.maxFailures)})`;
  }
}

function toListed(
  row: ListedRow,
): Omit<ListedOrder, 'paidVnd' | 'delivery' | 'isFetchable'> {
  return {
    id: row.id,
    orderCode: row.order_code,
    status: row.status as OrderStatus,
    fulfillmentMethod: row.fulfillment_method as FulfillmentMethod,
    recipientName: row.recipient_name,
    recipientPhone: row.recipient_phone ?? undefined,
    createdAt: row.created_at,
    ringCount: row.ring_count,
    firstRingName: row.first_ring_name ?? '',
    totalVnd: row.total_vnd,
    depositExpiresAt: row.deposit_expires_at ?? undefined,
    waitingForStock: row.waiting_for_stock,
    waitingForFingerprint: row.waiting_for_fingerprint,
    hasEngravingToConfirm: row.has_engraving_to_confirm,
    hasShortageToDecide: row.has_shortage_to_decide,
  };
}
