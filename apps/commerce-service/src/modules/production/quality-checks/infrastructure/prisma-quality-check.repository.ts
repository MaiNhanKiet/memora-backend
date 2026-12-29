import { Injectable } from '@nestjs/common';
import { WORK_ORDER_REASONS } from '@app/contracts';
import type { orders, Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import { remainingOf } from '../../../shared/orders/remaining';
import { readableCode } from '../../../shared/readable-code';
import { Refusal } from '../../../shared/refusal';
import {
  changeWorkOrder,
  moveWork,
  recordWork,
  requireState,
  toChangedWork,
  type LockedWork,
} from '../../shared/infrastructure/change-work-order';
import { finishRepair } from '../../shared/infrastructure/repair-claim';
import { withNewCode } from '../../../shared/with-new-code';
import type { QualityCheckRepository } from '../application/quality-check.repository';

type Transaction = Prisma.TransactionClient;
type Input = Parameters<QualityCheckRepository['record']>[0];
type Output = ReturnType<QualityCheckRepository['record']>;

@Injectable()
export class PrismaQualityCheckRepository implements QualityCheckRepository {
  constructor(private readonly prisma: PrismaService) {}

  record(input: Input): Output {
    return withNewCode(() =>
      changeWorkOrder(this.prisma, input, (tx, locked) =>
        recordCheck(tx, locked, input, readableCode('MR-')),
      ),
    );
  }
}

async function recordCheck(
  tx: Transaction,
  { order, payments: paid, work }: LockedWork,
  { result, checklist, note, checkedByUserId, now }: Input,
  newSerialNo: string,
): Output {
  requireState(work, 'PENDING_QC');
  if (work.jeweler_user_id === checkedByUserId) {
    throw new Refusal(WORK_ORDER_REASONS.OWN_WORK);
  }
  const { id: checkId } = await tx.qc_checks.create({
    data: {
      work_order_id: work.id,
      result,
      checklist: { ...checklist },
      note,
      checked_by_user_id: checkedByUserId,
      checked_at: now,
    },
    select: { id: true },
  });
  if (result === 'FAILED') {
    await moveWork(tx, work, {
      to: 'IN_PROGRESS',
      ring: { from: 'PENDING_QC', to: 'IN_PRODUCTION' },
      now,
    });
    await recordWork(tx, work, 'ORDER_RING_CHECK_FAILED', checkedByUserId, {
      note: note ?? null,
    });
    return { work: toChangedWork(work), checkId };
  }
  if (work.work_type === 'WARRANTY') {
    const repaired = await finishRepair(tx, work, checkedByUserId, now);
    await moveWork(tx, work, {
      to: 'COMPLETED',
      ring: { from: 'QC_PASSED', to: 'QC_PASSED' },
      data: { completed_at: now },
      now,
    });
    await recordWork(tx, work, 'ORDER_RING_CHECK_PASSED', checkedByUserId);
    return { work: toChangedWork(work), checkId, repaired };
  }
  // A ring has one serial number for its whole life, also after it was made again.
  const serialNo = work.ring_items.serial_no ?? newSerialNo;
  await moveWork(tx, work, {
    to: 'COMPLETED',
    ring: { from: 'PENDING_QC', to: 'QC_PASSED', serialNo },
    data: { completed_at: now },
    now,
  });
  await recordWork(tx, work, 'ORDER_RING_CHECK_PASSED', checkedByUserId, {
    serial_no: [work.ring_items.serial_no, serialNo],
  });
  const isReady = await finishOrder(tx, order, checkedByUserId, now);
  return {
    work: toChangedWork(work),
    checkId,
    orderReady: isReady
      ? { remainingVnd: await remainingOf(tx, { order, payments: paid }) }
      : undefined,
  };
}

/** The last ring makes the whole order ready (PRO-10). */
async function finishOrder(
  tx: Transaction,
  order: orders,
  actorUserId: string,
  now: Date,
): Promise<boolean> {
  const unfinished = await tx.ring_items.count({
    where: { order_id: order.id, status: { not: 'QC_PASSED' } },
  });
  if (unfinished > 0) return false;
  const { count } = await tx.orders.updateMany({
    where: { id: order.id, status: 'PROCESSING' },
    data: { status: 'READY_FOR_FULFILLMENT', updated_at: now },
  });
  if (count === 0) return false;
  await recordAudit(tx, {
    actorUserId,
    action: 'ORDER_READY',
    entityType: 'orders',
    entityId: order.id,
    changes: { status: ['PROCESSING', 'READY_FOR_FULFILLMENT'] },
  });
  return true;
}
