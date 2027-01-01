import { Injectable } from '@nestjs/common';
import { WORK_ORDER_REASONS } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { Refusal } from '../../../shared/refusal';
import { lockStock } from '../../../shared/stock-levels/hold-stock';
import {
  issueHeld,
  type HeldPieces,
} from '../../../shared/stock-levels/move-stock';
import type { V3Client } from '../../../shared/v3-client';
import type { ChangedWork } from '../../shared/application/production-notices';
import { partBlocks, repairBlocks } from '../../shared/domain/ring-blocks';
import type { RingPart } from '../../shared/domain/stored-work-order';
import {
  changeWorkOrder,
  moveWork,
  recordWork,
  requireState,
  toChangedWork,
} from '../../shared/infrastructure/change-work-order';
import { readContents } from '../../shared/infrastructure/ring-contents';
import {
  isExchange,
  type WorkOrderRow,
} from '../../shared/infrastructure/work-order-row';
import type { JewelerWorkRepository } from '../application/jeweler-work.repository';

type Input<K extends keyof JewelerWorkRepository> = Parameters<
  JewelerWorkRepository[K]
>[0];

@Injectable()
export class PrismaJewelerWorkRepository implements JewelerWorkRepository {
  constructor(private readonly prisma: PrismaService) {}

  start({
    now,
    ...own
  }: Input<'start'>): Promise<{ work: ChangedWork; isFirstOfOrder: boolean }> {
    return changeWorkOrder(this.prisma, own, async (tx, { work }) => {
      requireState(work, 'ASSIGNED', 'IN_PROGRESS');
      requireNoIssue(work);
      await lockStock(tx);
      const parts = await readParts(tx, work.ring_item_id);
      requireParts(work, parts, false);
      const held = parts.flatMap(({ allocations }) =>
        allocations
          .filter(({ status }) => status === 'RESERVED')
          .map((item): HeldPieces => ({
            id: item.allocationId,
            stock_lot_id: item.lotId,
            quantity: item.quantity,
          })),
      );
      const blanks = parts.flatMap(({ workshopBlank }) =>
        workshopBlank?.status === 'QC_PASSED' ? [workshopBlank.id] : [],
      );
      const isStart = work.status === 'ASSIGNED';
      if (!isStart && held.length + blanks.length === 0) {
        return { work: toChangedWork(work), isFirstOfOrder: false };
      }
      const isFirstOfOrder =
        isStart &&
        work.work_type === 'PRODUCTION' &&
        (await tx.work_orders.count({
          where: {
            started_at: { not: null },
            ring_items: { order_id: work.ring_items.order_id },
          },
        })) === 0;
      await issueHeld(tx, held, { actorUserId: own.jewelerUserId, now });
      await tx.custom_blank_orders.updateMany({
        where: { id: { in: blanks }, status: 'QC_PASSED' },
        data: { status: 'ISSUED', updated_at: now },
      });
      if (isStart) {
        await moveWork(tx, work, {
          to: 'IN_PROGRESS',
          ring: { from: 'ASSIGNED', to: 'IN_PRODUCTION' },
          data: { started_at: now },
          now,
        });
      }
      await recordWork(
        tx,
        work,
        isStart ? 'ORDER_WORK_STARTED' : 'ORDER_PARTS_ISSUED',
        own.jewelerUserId,
        {
          parts: parts.flatMap(({ item, allocations }) =>
            allocations
              .filter(({ status }) => status === 'RESERVED')
              .map(
                ({ quantity, lotCode }) =>
                  `${quantity} × ${item?.name ?? ''}, lô ${lotCode}`,
              ),
          ),
          ...(blanks.length > 0 && { workshop_blank: true }),
        },
      );
      return { work: toChangedWork(work), isFirstOfOrder };
    });
  }

  reportIssue({
    note,
    now,
    ...own
  }: Input<'reportIssue'>): Promise<ChangedWork | undefined> {
    return changeWorkOrder(this.prisma, own, async (tx, { work }) => {
      requireState(work, 'ASSIGNED', 'IN_PROGRESS');
      if (work.issue_note === note) return undefined;
      const { count } = await tx.work_orders.updateMany({
        where: { id: work.id, status: work.status },
        data: { issue_note: note, updated_at: now },
      });
      if (count === 0) throw new Refusal(WORK_ORDER_REASONS.STATE_CHANGED);
      await recordWork(
        tx,
        work,
        'ORDER_WORK_ISSUE_REPORTED',
        own.jewelerUserId,
        { issue_note: [work.issue_note, note] },
      );
      return toChangedWork(work);
    });
  }

  complete({
    now,
    ...own
  }: Input<'complete'>): Promise<ChangedWork | undefined> {
    return changeWorkOrder(this.prisma, own, async (tx, { work }) => {
      if (work.status === 'PENDING_QC') return undefined;
      requireState(work, 'IN_PROGRESS');
      requireNoIssue(work);
      await lockStock(tx);
      requireParts(work, await readParts(tx, work.ring_item_id), true);
      await moveWork(tx, work, {
        to: 'PENDING_QC',
        ring: { from: 'IN_PRODUCTION', to: 'PENDING_QC' },
        now,
      });
      await recordWork(tx, work, 'ORDER_WORK_COMPLETED', own.jewelerUserId);
      return toChangedWork(work);
    });
  }
}

function requireNoIssue(work: WorkOrderRow): void {
  if (work.issue_note !== null) {
    throw new Refusal(WORK_ORDER_REASONS.ISSUE_OPEN);
  }
}

function requireParts(
  work: WorkOrderRow,
  parts: readonly RingPart[],
  mustBeReceived: boolean,
): void {
  const isRepair = work.work_type === 'WARRANTY' && !isExchange(work);
  const blocksOf = isRepair ? repairBlocks : partBlocks;
  const blocks = blocksOf(parts, { mustBeReceived });
  if (blocks.length > 0) {
    throw new Refusal(WORK_ORDER_REASONS.PARTS_MISSING, blocks);
  }
}

async function readParts(
  client: V3Client,
  ringItemId: string,
): Promise<readonly RingPart[]> {
  return (
    (await readContents(client, [ringItemId])).get(ringItemId)?.parts ?? []
  );
}
