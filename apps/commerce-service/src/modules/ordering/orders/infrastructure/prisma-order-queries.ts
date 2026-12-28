import { Injectable } from '@nestjs/common';
import type {
  FulfillmentMethod,
  OrderActionCounts,
  OrderStageCounts,
  OrderStatus,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { MISSING_STOCK } from '../../../shared/stock-levels/hold-stock';
import type {
  ListedOrder,
  OrderFilter,
  OrderQueries,
  RecordedEvent,
} from '../application/order-queries.port';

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

/** As `ringBlocks` of Production says it: a ring waits for nothing but a Jeweler. */
const READY_TO_ASSIGN = Prisma.sql`(
  o.status = 'PROCESSING' AND EXISTS (
    SELECT 1 FROM ordering.ring_items r
    WHERE r.order_id = o.id AND r.status = 'PREPARING'
      AND NOT EXISTS (
        SELECT 1 FROM ordering.ring_item_components c
        WHERE c.ring_item_id = r.id AND ${MISSING_STOCK})
      AND NOT EXISTS (
        SELECT 1 FROM ordering.ring_item_components c
        JOIN inventory.stock_allocations a
          ON a.ring_item_component_id = c.id AND a.status = 'RESERVED'
        JOIN inventory.stock_lots l ON l.id = a.stock_lot_id AND l.status = 'BLOCKED'
        WHERE c.ring_item_id = r.id)
      AND NOT EXISTS (
        SELECT 1 FROM ordering.ring_item_components c
        WHERE c.ring_item_id = r.id AND c.component_type = 'CUSTOM_BLANK'
          AND NOT EXISTS (
            SELECT 1 FROM inventory.custom_blank_orders b
            WHERE b.ring_item_component_id = c.id AND b.status = 'QC_PASSED'))
      AND NOT EXISTS (
        SELECT 1 FROM personalization.ring_engravings e
        WHERE e.ring_item_id = r.id AND e.status <> 'CONFIRMED')))`;

interface ListedRow {
  id: string;
  order_code: string;
  status: string;
  fulfillment_method: string;
  recipient_name: string;
  recipient_phone: string;
  created_at: Date;
  ring_count: number;
  first_ring_name: string | null;
  total_vnd: bigint;
  deposit_expires_at: Date | null;
  waiting_for_stock: boolean;
  waiting_for_fingerprint: boolean;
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
          ${WAITS_FOR_FINGERPRINT} AS waiting_for_fingerprint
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
    return { items: rows.map(toListed), total };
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

  async events(orderId: string): Promise<RecordedEvent[]> {
    const rows = await this.prisma.audit_events.findMany({
      where: { entity_type: 'orders', entity_id: orderId },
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
  if (waiting) {
    conditions.push(
      waiting === 'STOCK' ? WAITS_FOR_STOCK : WAITS_FOR_FINGERPRINT,
    );
  }
  return Prisma.join(conditions, ' AND ');
}

function toListed(row: ListedRow): ListedOrder {
  return {
    id: row.id,
    orderCode: row.order_code,
    status: row.status as OrderStatus,
    fulfillmentMethod: row.fulfillment_method as FulfillmentMethod,
    recipientName: row.recipient_name,
    recipientPhone: row.recipient_phone,
    createdAt: row.created_at,
    ringCount: row.ring_count,
    firstRingName: row.first_ring_name ?? '',
    totalVnd: row.total_vnd,
    depositExpiresAt: row.deposit_expires_at ?? undefined,
    waitingForStock: row.waiting_for_stock,
    waitingForFingerprint: row.waiting_for_fingerprint,
  };
}
