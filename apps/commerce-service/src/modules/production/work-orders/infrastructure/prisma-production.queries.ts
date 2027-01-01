import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { readSnapshot } from '../../../shared/orders/design-snapshot';
import { RING_IS_READY } from '../../../shared/ring-readiness/ring-readiness';
import { readReworkNotes } from '../../../shared/ring-production/rework-notes';
import { OPEN_WORK } from '../../../shared/ring-production/end-production';
import type { Person } from '../../shared/domain/stored-work-order';
import { lateOn } from '../../shared/infrastructure/prisma-work-order.reader';
import { madeRings } from '../../shared/infrastructure/made-rings';
import { readContents } from '../../shared/infrastructure/ring-contents';
import { dayOf, personOf } from '../../shared/infrastructure/work-order-row';
import type {
  OpenWorkCounts,
  ProductionQueries,
  ReadyRing,
  WaitingRing,
} from '../application/work-order.repository';

@Injectable()
export class PrismaProductionQueries implements ProductionQueries {
  constructor(private readonly prisma: PrismaService) {}

  newReadyRings(
    of?: Parameters<ProductionQueries['newReadyRings']>[0],
  ): Promise<ReadyRing[]> {
    return this.prisma.$queryRaw<ReadyRing[]>`
      SELECT r.id AS "ringItemId", o.id AS "orderId", o.order_code AS "orderCode"
      FROM ordering.ring_items r
      JOIN ordering.orders o ON o.id = r.order_id
      JOIN ordering.payments p ON p.order_id = o.id
        AND p.payment_type = 'DEPOSIT' AND p.status = 'SUCCEEDED'
      WHERE o.status = 'PROCESSING' AND ${RING_IS_READY}
        AND NOT EXISTS (
          SELECT 1 FROM production.work_orders w WHERE w.ring_item_id = r.id)
        AND (${of?.orderId ?? null}::uuid IS NULL OR o.id = ${of?.orderId ?? null}::uuid)
        AND (${of?.ringItemId ?? null}::uuid IS NULL OR r.id = ${of?.ringItemId ?? null}::uuid)
      ORDER BY p.paid_at, o.order_code, r.item_no`;
  }

  /** All of them: whether one is ready is decided by `ringBlocks`, not by the database. */
  async waitingRings(): Promise<WaitingRing[]> {
    const rings = await this.prisma.ring_items.findMany({
      // A ring leaves PREPARING together with a work order.
      where: { status: 'PREPARING', orders: { status: 'PROCESSING' } },
      include: {
        orders: { select: { order_code: true } },
        quotes: {
          select: {
            expected_completion_date: true,
            quote_requests: { select: { reviewed_by_user_id: true } },
          },
        },
      },
    });
    const [contents, deposits, made] = await Promise.all([
      readContents(
        this.prisma,
        rings.map(({ id }) => id),
      ),
      this.prisma.payments.findMany({
        where: {
          payment_type: 'DEPOSIT',
          status: 'SUCCEEDED',
          order_id: { in: rings.map(({ order_id }) => order_id) },
        },
        select: { order_id: true, paid_at: true },
      }),
      madeRings(
        this.prisma,
        rings.map(({ id }) => id),
      ),
    ]);
    const isRework = ({ id }: { id: string }) => made.has(id);
    const reworkNotes = await readReworkNotes(
      this.prisma,
      rings.filter(isRework).map(({ order_id }) => order_id),
    );
    return rings
      .map((ring): WaitingRing => {
        const deposit = deposits.find((row) => row.order_id === ring.order_id);
        return {
          id: ring.id,
          itemNo: ring.item_no,
          orderId: ring.order_id,
          orderCode: ring.orders.order_code,
          depositPaidAt: deposit?.paid_at ?? ring.created_at,
          design: readSnapshot(ring.design_snapshot),
          quotedDate: isRework(ring)
            ? undefined
            : dayOf(ring.quotes?.expected_completion_date),
          reviewerId:
            ring.quotes?.quote_requests.reviewed_by_user_id ?? undefined,
          isRework: isRework(ring),
          reworkNote: reworkNotes.find(({ ringItemIds }) =>
            ringItemIds.includes(ring.id),
          )?.note,
          parts: contents.get(ring.id)?.parts ?? [],
          engravings: contents.get(ring.id)?.engravings ?? [],
        };
      })
      .sort(
        (a, b) =>
          a.depositPaidAt.getTime() - b.depositPaidAt.getTime() ||
          a.orderCode.localeCompare(b.orderCode) ||
          a.itemNo - b.itemNo,
      );
  }

  async loads(
    userIds: readonly string[],
  ): Promise<(Person & OpenWorkCounts)[]> {
    const ids = [...userIds];
    const [users, groups] = await Promise.all([
      this.prisma.users.findMany({
        where: { id: { in: ids } },
        select: { id: true, full_name: true },
      }),
      this.prisma.work_orders.groupBy({
        by: ['jeweler_user_id', 'status'],
        where: { jeweler_user_id: { in: ids }, status: { in: [...OPEN_WORK] } },
        _count: { _all: true },
      }),
    ]);
    return users.map((user) => ({
      ...personOf(user),
      ...toOpenCounts(
        groups.filter(({ jeweler_user_id }) => jeweler_user_id === user.id),
      ),
    }));
  }

  async counts(
    today: string,
  ): Promise<OpenWorkCounts & { late: number; withIssue: number }> {
    const [groups, late, withIssue] = await Promise.all([
      this.prisma.work_orders.groupBy({
        by: ['status'],
        where: { status: { in: [...OPEN_WORK] } },
        _count: { _all: true },
      }),
      this.prisma.work_orders.count({ where: lateOn(today) }),
      this.prisma.work_orders.count({ where: { issue_note: { not: null } } }),
    ]);
    return { ...toOpenCounts(groups), late, withIssue };
  }
}

function toOpenCounts(
  groups: readonly {
    readonly status: string;
    readonly _count: { readonly _all: number };
  }[],
): OpenWorkCounts {
  const countOf = (status: (typeof OPEN_WORK)[number]) =>
    groups.find((group) => group.status === status)?._count._all ?? 0;
  return {
    assigned: countOf('ASSIGNED'),
    inProgress: countOf('IN_PROGRESS'),
    pendingQc: countOf('PENDING_QC'),
  };
}
