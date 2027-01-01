import type { IssuedPartDecision } from '@app/contracts';
import type { Prisma } from '../../../../generated/prisma/client';
import { recordAudit } from '../audit-trail/record-audit';
import { describePart, type IssuedPart } from '../stock-levels/issued-parts';
import { returnIssued, scrapIssued } from '../stock-levels/move-stock';

/** Work a Jeweler has to stop. */
export interface EndedWork {
  readonly workOrderId: string;
  readonly workOrderCode: string;
  readonly jewelerUserId: string;
}

export const OPEN_WORK = ['ASSIGNED', 'IN_PROGRESS', 'PENDING_QC'] as const;

/**
 * Ends the work on every ring of an order that is cancelled: the order and the stock are locked, and
 * the caller goes on with `releaseStock` and `serveWaitingRings`.
 *
 * `decisions`: for each part of `issued`. `LATER`: they stay with the Jeweler until a Manager returns
 * or scraps them one by one, which is possible for an order that is over.
 */
export async function endProduction(
  tx: Prisma.TransactionClient,
  {
    orderId,
    issued,
    decisions,
    reason,
    actorUserId,
    now,
  }: {
    readonly orderId: string;
    readonly issued: readonly IssuedPart[];
    readonly decisions: readonly IssuedPartDecision[] | 'LATER';
    readonly reason: string;
    readonly actorUserId: string;
    readonly now: Date;
  },
): Promise<EndedWork[]> {
  const work = await tx.work_orders.findMany({
    where: {
      status: { in: [...OPEN_WORK] },
      ring_items: { order_id: orderId },
    },
    orderBy: { created_at: 'asc' },
  });
  await tx.work_orders.updateMany({
    where: { id: { in: work.map(({ id }) => id) } },
    data: { status: 'CANCELLED', issue_note: null, updated_at: now },
  });

  const decidedAs = (action: IssuedPartDecision['action']) =>
    decisions === 'LATER'
      ? []
      : issued.filter(({ id }) =>
          decisions.some(
            (item) => item.allocationId === id && item.action === action,
          ),
        );
  const returned = decidedAs('RETURN');
  const scrapped = decidedAs('SCRAP');
  await returnIssued(tx, returned, { actorUserId, reason, now });
  await scrapIssued(tx, scrapped, now);

  const ofOrder = {
    ring_item_components: { ring_items: { order_id: orderId } },
  };
  const unused = await tx.custom_blank_orders.updateMany({
    where: { status: { in: ['ORDERED', 'QC_PASSED'] }, ...ofOrder },
    data: { status: 'CANCELLED', reason, updated_at: now },
  });
  // It is made for this ring only: nobody else can use it.
  const used = await tx.custom_blank_orders.updateMany({
    where: { status: 'ISSUED', ...ofOrder },
    data: { status: 'SCRAPPED', reason, updated_at: now },
  });

  if (work.length + issued.length + unused.count + used.count > 0) {
    await recordAudit(tx, {
      actorUserId,
      action: 'ORDER_PRODUCTION_ENDED',
      entityType: 'orders',
      entityId: orderId,
      changes: {
        work_orders: work.map(({ work_order_code }) => work_order_code),
        parts_returned: returned.map(describePart),
        parts_scrapped: scrapped.map(describePart),
        ...(decisions === 'LATER' && {
          parts_undecided: issued.map(describePart),
        }),
        workshop_blanks_cancelled: unused.count,
        workshop_blanks_scrapped: used.count,
      },
    });
  }
  return work.map((row) => ({
    workOrderId: row.id,
    workOrderCode: row.work_order_code,
    jewelerUserId: row.jeweler_user_id,
  }));
}
