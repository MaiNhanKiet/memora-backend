import { Injectable } from '@nestjs/common';
import {
  WORKSHOP_BLANK_REASONS,
  type WorkshopBlankFilter,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  exchangesInWork,
  RINGS_TO_MAKE,
} from '../../../shared/claims/exchange-in-work';
import { readSnapshot } from '../../../shared/orders/design-snapshot';
import { lockOrder } from '../../../shared/orders/lock-order';
import { Refusal } from '../../../shared/refusal';
import {
  readStoredSpec,
  readStoredWorkshop,
} from '../../../shared/ring-designs/quote-figures-json';
import { lockStock } from '../../../shared/stock-levels/hold-stock';
import type { V3Client } from '../../../shared/v3-client';
import type {
  StoredWorkshopBlank,
  WorkshopBlankRepository,
} from '../application/workshop-blank.repository';

type Input<K extends keyof WorkshopBlankRepository> = Parameters<
  WorkshopBlankRepository[K]
>[0];
type Transaction = Prisma.TransactionClient;

/** A part of a ring with its order and what was quoted for it. */
const PART_OF_RING = {
  ring_items: {
    include: {
      orders: { select: { id: true, order_code: true, status: true } },
      quotes: {
        select: {
          workshop_quote: true,
          expected_completion_date: true,
          quote_requests: { select: { technical_spec: true } },
        },
      },
    },
  },
} satisfies Prisma.ring_item_componentsInclude;

/** Under warranty a ring is made only when it is exchanged. */
const BEING_MADE = {
  status: 'IN_PROGRESS',
  OR: [
    { work_type: { not: 'WARRANTY' } },
    { claims: { some: { resolution: 'EXCHANGE' } } },
  ],
} satisfies Prisma.work_ordersWhereInput;

const PERSON = { select: { id: true, full_name: true } } as const;

const WITH_RING = {
  ring_item_components: { include: PART_OF_RING },
  users_custom_blank_orders_ordered_by_user_idTousers: PERSON,
  users_custom_blank_orders_qc_by_user_idTousers: PERSON,
} satisfies Prisma.custom_blank_ordersInclude;

type PartRow = Prisma.ring_item_componentsGetPayload<{
  include: typeof PART_OF_RING;
}>;
type BlankRow = Prisma.custom_blank_ordersGetPayload<{
  include: typeof WITH_RING;
}>;

interface Change {
  readonly action: string;
  readonly data: Prisma.custom_blank_ordersUncheckedUpdateManyInput;
  readonly changes: Record<string, [Prisma.JsonValue, Prisma.JsonValue]>;
}

@Injectable()
export class PrismaWorkshopBlankRepository implements WorkshopBlankRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    status: WorkshopBlankFilter | undefined,
    page: { skip: number; take: number },
  ): Promise<{ items: StoredWorkshopBlank[]; total: number }> {
    if (status === 'TO_ORDER') return this.listToOrder(page);
    const where = { status };
    const [rows, total] = await Promise.all([
      this.prisma.custom_blank_orders.findMany({
        where,
        include: WITH_RING,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.custom_blank_orders.count({ where }),
    ]);
    return { items: await toStoredBlanks(this.prisma, rows), total };
  }

  async order({
    componentId,
    terms,
    actorUserId,
    now,
  }: Input<'order'>): Promise<StoredWorkshopBlank> {
    // The order of a part never changes, so it can be read before the lock.
    const part = await this.prisma.ring_item_components.findUnique({
      where: { id: componentId },
      include: { ring_items: { select: { order_id: true } } },
    });
    if (!part) throw new Refusal(WORKSHOP_BLANK_REASONS.PART_NOT_FOUND);
    if (part.component_type !== 'CUSTOM_BLANK') {
      throw new Refusal(WORKSHOP_BLANK_REASONS.NOT_FROM_WORKSHOP);
    }
    return this.prisma.$transaction(async (tx) => {
      const { order } = await lockOrder(tx, part.ring_items.order_id);
      await lockStock(tx);
      const exchanges = await exchangesInWork(tx, [part.ring_item_id]);
      if (order.status !== 'PROCESSING' && exchanges.size === 0) {
        throw new Refusal(WORKSHOP_BLANK_REASONS.ORDER_NOT_PROCESSING);
      }
      const open = await tx.custom_blank_orders.findFirst({
        where: {
          ring_item_component_id: componentId,
          status: { in: ['ORDERED', 'QC_PASSED', 'ISSUED'] },
        },
      });
      if (open) throw new Refusal(WORKSHOP_BLANK_REASONS.ALREADY_ORDERED);
      const { id } = await tx.custom_blank_orders.create({
        data: {
          ring_item_component_id: componentId,
          status: 'ORDERED',
          supplier_name: terms.supplierName,
          unit_cost_vnd: terms.unitCostVnd,
          cad_reference: terms.cadReference,
          expected_at: dateOf(terms.expectedAt),
          ordered_by_user_id: actorUserId,
          created_at: now,
          updated_at: now,
        },
        select: { id: true },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'WORKSHOP_BLANK_ORDERED',
        entityType: 'custom_blank_orders',
        entityId: id,
        changes: {
          order_code: order.order_code,
          supplier_name: [null, terms.supplierName],
          unit_cost_vnd: [null, Number(terms.unitCostVnd)],
          cad_reference: [null, terms.cadReference ?? null],
          expected_at: [null, terms.expectedAt ?? null],
        },
      });
      return readBlank(tx, id);
    });
  }

  change({
    terms: { supplierName, unitCostVnd, cadReference, expectedAt },
    ...input
  }: Input<'change'>): Promise<StoredWorkshopBlank> {
    return this.update(input, ['ORDERED'], (_tx, row) => {
      const data = {
        supplier_name: supplierName ?? row.supplier_name,
        unit_cost_vnd: unitCostVnd ?? row.unit_cost_vnd,
        cad_reference:
          cadReference === undefined ? row.cad_reference : cadReference || null,
        expected_at: expectedAt ? dateOf(expectedAt) : row.expected_at,
      };
      return {
        action: 'WORKSHOP_BLANK_CHANGED',
        data,
        changes: {
          supplier_name: [row.supplier_name, data.supplier_name],
          unit_cost_vnd: [
            Number(row.unit_cost_vnd),
            Number(data.unit_cost_vnd),
          ],
          cad_reference: [row.cad_reference, data.cad_reference],
          expected_at: [dayOf(row.expected_at), dayOf(data.expected_at)],
        },
      };
    });
  }

  check({
    result,
    reason,
    ...input
  }: Input<'check'>): Promise<StoredWorkshopBlank> {
    return this.update(input, ['ORDERED'], (_tx, row) => {
      const status = result === 'PASSED' ? 'QC_PASSED' : 'QC_FAILED';
      return {
        action: 'WORKSHOP_BLANK_CHECKED',
        data: {
          status,
          reason,
          qc_at: input.now,
          qc_by_user_id: input.actorUserId,
        },
        changes: {
          status: [row.status, status],
          ...(reason && { reason: [null, reason] }),
        },
      };
    });
  }

  cancel({ reason, ...input }: Input<'cancel'>): Promise<StoredWorkshopBlank> {
    const possibleIn = ['ORDERED', 'QC_PASSED', 'ISSUED'];
    return this.update(input, possibleIn, async (tx, row) => {
      const isIssued = row.status === 'ISSUED';
      if (isIssued) await requireRingInWork(tx, row);
      const status = isIssued ? 'SCRAPPED' : 'CANCELLED';
      return {
        action: `WORKSHOP_BLANK_${status}`,
        data: { status, reason },
        changes: { status: [row.status, status], reason: [null, reason] },
      };
    });
  }

  /** Writes nothing when `change` leaves everything as it is. */
  private async update(
    {
      blankId,
      actorUserId,
      now,
    }: { blankId: string; actorUserId: string; now: Date },
    possibleIn: readonly string[],
    change: (tx: Transaction, row: BlankRow) => Change | Promise<Change>,
  ): Promise<StoredWorkshopBlank> {
    const found = await this.prisma.custom_blank_orders.findUnique({
      where: { id: blankId },
      select: {
        ring_item_components: {
          select: { ring_items: { select: { order_id: true } } },
        },
      },
    });
    if (!found) throw new Refusal(WORKSHOP_BLANK_REASONS.NOT_FOUND);
    return this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, found.ring_item_components.ring_items.order_id);
      await lockStock(tx);
      const row = await tx.custom_blank_orders.findUniqueOrThrow({
        where: { id: blankId },
        include: WITH_RING,
      });
      if (!possibleIn.includes(row.status)) {
        throw new Refusal(WORKSHOP_BLANK_REASONS.STATE_CHANGED);
      }
      const { action, data, changes } = await change(tx, row);
      const changed = Object.fromEntries(
        Object.entries(changes).filter(
          ([, [before, after]]) => before !== after,
        ),
      );
      if (Object.keys(changed).length === 0) return readBlank(tx, blankId);
      await tx.custom_blank_orders.update({
        where: { id: blankId, status: row.status },
        data: { ...data, updated_at: now },
      });
      await recordAudit(tx, {
        actorUserId,
        action,
        entityType: 'custom_blank_orders',
        entityId: blankId,
        changes: changed,
      });
      return readBlank(tx, blankId);
    });
  }

  private async listToOrder({
    skip,
    take,
  }: {
    skip: number;
    take: number;
  }): Promise<{ items: StoredWorkshopBlank[]; total: number }> {
    const waiting = Prisma.sql`
      FROM ordering.ring_item_components c
      JOIN ordering.ring_items r ON r.id = c.ring_item_id
      JOIN ordering.orders o ON o.id = r.order_id
      ${RINGS_TO_MAKE}
      WHERE c.component_type = 'CUSTOM_BLANK' AND NOT EXISTS (
        SELECT 1 FROM inventory.custom_blank_orders b
        WHERE b.ring_item_component_id = c.id
          AND b.status IN ('ORDERED', 'QC_PASSED', 'ISSUED'))`;
    const [ids, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT c.id ${waiting}
        ORDER BY made.since, o.id, r.item_no LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total ${waiting}`,
    ]);
    const parts = await this.prisma.ring_item_components.findMany({
      where: { id: { in: ids.map(({ id }) => id) } },
      include: PART_OF_RING,
    });
    const exchanges = await exchangesInWork(
      this.prisma,
      parts.map(({ ring_item_id }) => ring_item_id),
    );
    const items = ids.flatMap(({ id }): StoredWorkshopBlank[] => {
      const part = parts.find((row) => row.id === id);
      return part
        ? [
            {
              status: 'TO_ORDER',
              isRingInWork: false,
              exchange: exchanges.get(part.ring_item_id),
              ...toRing(part),
            },
          ]
        : [];
    });
    return { items, total };
  }
}

/**
 * As for the other parts a Jeweler has: a ring that is checked or finished keeps what it is made of. A repair
 * does not change the blank either: nobody orders another one for it.
 */
async function requireRingInWork(tx: Transaction, row: BlankRow) {
  const work = await tx.work_orders.findFirst({
    where: {
      ring_item_id: row.ring_item_components.ring_item_id,
      ...BEING_MADE,
    },
  });
  if (!work) throw new Refusal(WORKSHOP_BLANK_REASONS.RING_NOT_IN_WORK);
}

async function readBlank(
  client: V3Client | Transaction,
  id: string,
): Promise<StoredWorkshopBlank> {
  const row = await client.custom_blank_orders.findUniqueOrThrow({
    where: { id },
    include: WITH_RING,
  });
  return (await toStoredBlanks(client, [row]))[0];
}

/** Work orders have a partial unique index on their ring, so they are read by themselves. */
async function toStoredBlanks(
  client: V3Client,
  rows: readonly BlankRow[],
): Promise<StoredWorkshopBlank[]> {
  const ringIds = rows.map((row) => row.ring_item_components.ring_item_id);
  const exchanges = await exchangesInWork(client, ringIds);
  const work = await client.work_orders.findMany({
    where: { ring_item_id: { in: ringIds }, ...BEING_MADE },
    select: { ring_item_id: true },
  });
  const inWork = new Set(work.map(({ ring_item_id }) => ring_item_id));
  return rows.map((row, index) => ({
    ...toStoredBlank(row, inWork.has(ringIds[index])),
    exchange: exchanges.get(ringIds[index]),
  }));
}

function toRing(
  part: PartRow,
): Omit<
  StoredWorkshopBlank,
  'status' | 'ordered' | 'isRingInWork' | 'exchange'
> {
  const { ring_items: ring } = part;
  const { orders: order, quotes: quote } = ring;
  const workshop = readStoredWorkshop(quote?.workshop_quote ?? null);
  const spec = readStoredSpec(quote?.quote_requests.technical_spec ?? null);
  return {
    componentId: part.id,
    orderId: order.id,
    orderCode: order.order_code,
    ringItemId: ring.id,
    itemNo: ring.item_no,
    design: readSnapshot(ring.design_snapshot),
    quoted: {
      supplierName: workshop?.supplierName,
      unitCostVnd: workshop?.blankCostVnd,
      leadTimeDays: workshop?.leadTimeDays,
      weightG: spec?.weightG,
      bandWidthMm: spec?.bandWidthMm,
      bandThicknessMm: spec?.bandThicknessMm,
      faceWidthMm: spec?.faceWidthMm,
      promisedDate: dayOf(quote?.expected_completion_date) ?? undefined,
    },
  };
}

function toStoredBlank(
  row: BlankRow,
  isRingInWork: boolean,
): StoredWorkshopBlank {
  const orderedBy = row.users_custom_blank_orders_ordered_by_user_idTousers;
  const checkedBy = row.users_custom_blank_orders_qc_by_user_idTousers;
  return {
    status: row.status as WorkshopBlankFilter,
    isRingInWork,
    ...toRing(row.ring_item_components),
    ordered: {
      id: row.id,
      supplierName: row.supplier_name,
      unitCostVnd: row.unit_cost_vnd,
      cadReference: row.cad_reference ?? undefined,
      expectedAt: dayOf(row.expected_at) ?? undefined,
      checkedAt: row.qc_at ?? undefined,
      checkedBy: checkedBy
        ? { userId: checkedBy.id, fullName: checkedBy.full_name }
        : undefined,
      reason: row.reason ?? undefined,
      orderedBy: { userId: orderedBy.id, fullName: orderedBy.full_name },
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  };
}

/** A DATE is midnight UTC here. */
function dayOf(date: Date | null | undefined): string | null {
  return date?.toISOString().slice(0, 10) ?? null;
}

function dateOf(day: string | undefined): Date | undefined {
  return day ? new Date(day) : undefined;
}
