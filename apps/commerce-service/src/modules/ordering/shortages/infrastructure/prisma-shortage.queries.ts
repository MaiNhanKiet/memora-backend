import { Injectable } from '@nestjs/common';
import type { ShortageChoice, StockLotKind } from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { RINGS_TO_MAKE } from '../../../shared/claims/exchange-in-work';
import { PART_NAMES, partName } from '../../../shared/stock-levels/part-name';
import {
  SHORTAGE_PARTS,
  toStoredShortage,
} from '../../shared/infrastructure/shortage-row';
import type {
  MissingPartRow,
  MissingRingPartRow,
  ShortageQueries,
  UndecidedOrder,
} from '../application/shortage.repository';

/** A shortage `s` with its part, its ring, its order and since when the ring waits (`made`). */
const SHORTAGES = Prisma.sql`
  ordering.material_shortages s
  JOIN ordering.ring_item_components c ON c.id = s.ring_item_component_id
  JOIN ordering.ring_items r ON r.id = c.ring_item_id
  JOIN ordering.orders o ON o.id = r.order_id
  ${RINGS_TO_MAKE}`;

const SKU_ID = Prisma.sql`coalesce(c.ring_variant_id, c.gemstone_id)`;

interface RingPartRow {
  sku_id: string;
  id: string;
  order_id: string;
  order_code: string;
  ring_item_id: string;
  item_no: number;
  position_code: string | null;
  missing_quantity: number;
  since: Date;
  expected_at: string | null;
  unavailable: boolean;
  manager_note: string | null;
  customer_choice: string | null;
  chosen_at: Date | null;
  created_at: Date;
  claim_id: string | null;
  claim_code: string | null;
}

@Injectable()
export class PrismaShortageQueries implements ShortageQueries {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    kind: StockLotKind | undefined,
    { skip, take }: { skip: number; take: number },
  ): Promise<{ items: MissingPartRow[]; total: number }> {
    const where = Prisma.sql`s.closed_at IS NULL ${
      kind
        ? Prisma.sql`AND (c.gemstone_id IS NOT NULL) = ${kind === 'GEMSTONE'}`
        : Prisma.empty
    }`;
    const [parts, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<
        { sku_id: string; component_id: string; total_missing: number }[]
      >`
        SELECT ${SKU_ID} AS sku_id, (array_agg(c.id))[1] AS component_id,
          sum(s.missing_quantity)::int AS total_missing
        FROM ${SHORTAGES}
        WHERE ${where}
        GROUP BY ${SKU_ID}
        ORDER BY min(made.since), ${SKU_ID}
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT count(DISTINCT ${SKU_ID})::int AS total
        FROM ${SHORTAGES} WHERE ${where}`,
    ]);
    const [rows, components] = await Promise.all([
      this.ringParts(
        Prisma.sql`s.closed_at IS NULL
          AND ${SKU_ID} = ANY(${parts.map(({ sku_id }) => sku_id)}::uuid[])`,
      ),
      this.prisma.ring_item_components.findMany({
        where: { id: { in: parts.map(({ component_id }) => component_id) } },
        include: PART_NAMES,
      }),
    ]);
    const items = parts.flatMap((part): MissingPartRow[] => {
      const component = components.find(({ id }) => id === part.component_id);
      if (!component) return [];
      return [
        {
          kind: component.gemstone_id ? 'GEMSTONE' : 'BLANK',
          skuId: part.sku_id,
          ...partName(component),
          totalMissing: part.total_missing,
          shortages: rows
            .filter(({ sku_id }) => sku_id === part.sku_id)
            .map(toRingPart),
        },
      ];
    });
    return { items, total };
  }

  async find(shortageId: string): Promise<MissingRingPartRow | undefined> {
    const [row] = await this.ringParts(Prisma.sql`s.id = ${shortageId}::uuid`);
    return row && toRingPart(row);
  }

  async listUndecided(answeredBefore: Date): Promise<UndecidedOrder[]> {
    const rows = await this.prisma.material_shortages.findMany({
      where: {
        closed_at: null,
        customer_choice: null,
        OR: [{ expected_at: { not: null } }, { unavailable: true }],
        // For a ring that is made again the customer has nothing to choose.
        ring_item_components: {
          ring_items: { orders: { status: 'PROCESSING' } },
        },
      },
      include: SHORTAGE_PARTS,
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    const orderIds = [
      ...new Set(
        rows.map((row) => row.ring_item_components.ring_items.order_id),
      ),
    ];
    const orders = await this.prisma.orders.findMany({
      where: { id: { in: orderIds } },
      select: { id: true, order_code: true, customer_id: true },
    });
    // The table has no moment of the answer; the audit log always has it.
    const answers = await this.prisma.audit_events.groupBy({
      by: ['entity_id'],
      where: {
        entity_type: 'orders',
        entity_id: { in: orderIds },
        action: 'ORDER_SHORTAGE_ANSWERED',
      },
      _max: { created_at: true },
    });
    return orders.flatMap((order): UndecidedOrder[] => {
      const answeredAt = answers.find(({ entity_id }) => entity_id === order.id)
        ?._max.created_at;
      if (!answeredAt || answeredAt > answeredBefore) return [];
      return [
        {
          orderId: order.id,
          orderCode: order.order_code,
          customerId: order.customer_id,
          answeredAt,
          parts: rows
            .filter(
              (row) =>
                row.ring_item_components.ring_items.order_id === order.id,
            )
            .map(toStoredShortage),
        },
      ];
    });
  }

  /** The one that waits longest first. */
  private ringParts(where: Prisma.Sql): Promise<RingPartRow[]> {
    return this.prisma.$queryRaw<RingPartRow[]>`
      SELECT ${SKU_ID} AS sku_id, s.id, o.id AS order_id, o.order_code,
        r.id AS ring_item_id, r.item_no, c.position_code, s.missing_quantity,
        made.since, to_char(s.expected_at, 'YYYY-MM-DD') AS expected_at,
        s.unavailable, s.manager_note, s.customer_choice, s.chosen_at, s.created_at,
        made.claim_id, made.claim_code
      FROM ${SHORTAGES}
      WHERE ${where}
      ORDER BY made.since, o.id, r.item_no, c.position_code, s.id`;
  }
}

function toRingPart(row: RingPartRow): MissingRingPartRow {
  return {
    id: row.id,
    orderId: row.order_id,
    orderCode: row.order_code,
    ringItemId: row.ring_item_id,
    itemNo: row.item_no,
    positionCode: row.position_code ?? undefined,
    missingQuantity: row.missing_quantity,
    depositPaidAt: row.since,
    expectedAt: row.expected_at ?? undefined,
    isUnavailable: row.unavailable,
    note: row.manager_note ?? undefined,
    choice: (row.customer_choice ?? undefined) as ShortageChoice | undefined,
    chosenAt: row.chosen_at ?? undefined,
    createdAt: row.created_at,
    claim:
      row.claim_id && row.claim_code
        ? { id: row.claim_id, code: row.claim_code }
        : undefined,
  };
}
