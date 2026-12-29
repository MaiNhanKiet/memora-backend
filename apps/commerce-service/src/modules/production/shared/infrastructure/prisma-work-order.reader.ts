import { Injectable } from '@nestjs/common';
import type {
  QcChecklist,
  QcResult,
  RingItemStatus,
  RingWorkType,
  WorkOrderState,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { readSnapshot } from '../../../shared/orders/design-snapshot';
import { readStoredSpec } from '../../../shared/ring-designs/quote-figures-json';
import { readReworkNotes } from '../../../shared/ring-production/rework-notes';
import { OPEN_WORK } from '../../../shared/ring-production/end-production';
import type {
  WorkOrderFilter,
  WorkOrderReader,
} from '../application/work-order-reader.port';
import type {
  ListedWorkOrder,
  StoredWorkOrder,
} from '../domain/stored-work-order';
import { readContents } from './ring-contents';
import {
  dateOf,
  dayOf,
  personOf,
  WITH_RING,
  type WorkOrderRow,
} from './work-order-row';

const PERSON = { select: { id: true, full_name: true } } as const;

/** Checks have a partial unique index too, so they are read by themselves. */
@Injectable()
export class PrismaWorkOrderReader implements WorkOrderReader {
  constructor(private readonly prisma: PrismaService) {}

  async find(
    id: string,
    jewelerUserId?: string,
  ): Promise<StoredWorkOrder | undefined> {
    const row = await this.prisma.work_orders.findFirst({
      where: { id, jeweler_user_id: jewelerUserId },
      include: {
        ...WITH_RING,
        users_work_orders_assigned_by_user_idTousers: PERSON,
      },
    });
    if (!row) return undefined;
    const ring = row.ring_items;
    const [contents, checks, reworkNotes] = await Promise.all([
      readContents(this.prisma, [ring.id]),
      this.prisma.qc_checks.findMany({
        where: { work_order_id: id },
        include: { users: PERSON },
        orderBy: [{ checked_at: 'asc' }, { id: 'asc' }],
      }),
      readReworkNotes(
        this.prisma,
        row.work_type === 'REWORK' ? [ring.order_id] : [],
      ),
    ]);
    const assignedBy = row.users_work_orders_assigned_by_user_idTousers;
    return {
      ...toListed(
        row,
        checks.filter(({ result }) => result === 'FAILED').length,
      ),
      instructions: row.instructions ?? undefined,
      // It can come back once more afterwards.
      reworkNote: reworkNotes.find(
        ({ ringItemIds, decidedAt }) =>
          ringItemIds.includes(ring.id) && decidedAt <= row.created_at,
      )?.note,
      ringStatus: ring.status as RingItemStatus,
      serialNo: ring.serial_no ?? undefined,
      spec: readStoredSpec(ring.quotes?.quote_requests.technical_spec ?? null),
      parts: contents.get(ring.id)?.parts ?? [],
      engravings: contents.get(ring.id)?.engravings ?? [],
      checks: checks.map((check) => ({
        id: check.id,
        result: check.result as QcResult,
        checklist: check.checklist as QcChecklist,
        note: check.note ?? undefined,
        checkedBy: personOf(check.users),
        checkedAt: check.checked_at,
      })),
      assignedBy: assignedBy ? personOf(assignedBy) : undefined,
    };
  }

  async list(
    filter: WorkOrderFilter,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ items: ListedWorkOrder[]; total: number }> {
    const where = toWhere(filter);
    const [rows, total] = await Promise.all([
      this.prisma.work_orders.findMany({
        where,
        include: WITH_RING,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.work_orders.count({ where }),
    ]);
    const failed = await this.prisma.qc_checks.groupBy({
      by: ['work_order_id'],
      where: {
        work_order_id: { in: rows.map(({ id }) => id) },
        result: 'FAILED',
      },
      _count: { _all: true },
    });
    return {
      items: rows.map((row) =>
        toListed(
          row,
          failed.find((item) => item.work_order_id === row.id)?._count._all ??
            0,
        ),
      ),
      total,
    };
  }
}

/** `isLate` in the database. `today`: `YYYY-MM-DD`. */
export function lateOn(today: string): Prisma.work_ordersWhereInput {
  const isBefore = { lt: dateOf(today) };
  return {
    status: { in: [...OPEN_WORK] },
    OR: [
      { due_date: isBefore },
      {
        due_date: null,
        work_type: 'PRODUCTION',
        ring_items: { quotes: { expected_completion_date: isBefore } },
      },
    ],
  };
}

function toWhere({
  status,
  jewelerUserId,
  lateOn: today,
  search,
}: WorkOrderFilter): Prisma.work_ordersWhereInput {
  const text = { contains: search, mode: 'insensitive' } as const;
  return {
    jeweler_user_id: jewelerUserId,
    AND: [
      { status },
      today ? lateOn(today) : {},
      search
        ? {
            OR: [
              { work_order_code: text },
              { ring_items: { orders: { order_code: text } } },
            ],
          }
        : {},
    ],
  };
}

function toListed(row: WorkOrderRow, failedChecks: number): ListedWorkOrder {
  const { ring_items: ring } = row;
  return {
    id: row.id,
    code: row.work_order_code,
    workType: row.work_type as RingWorkType,
    status: row.status as WorkOrderState,
    orderId: ring.orders.id,
    orderCode: ring.orders.order_code,
    ringItemId: ring.id,
    itemNo: ring.item_no,
    design: readSnapshot(ring.design_snapshot),
    jeweler: personOf(row.users_work_orders_jeweler_user_idTousers),
    dueDate: dayOf(row.due_date),
    quotedDate: dayOf(ring.quotes?.expected_completion_date),
    issueNote: row.issue_note ?? undefined,
    failedChecks,
    createdAt: row.created_at,
    startedAt: row.started_at ?? undefined,
    completedAt: row.completed_at ?? undefined,
    updatedAt: row.updated_at,
  };
}
