import { Injectable } from '@nestjs/common';
import {
  PROMISED_DATE,
  WORK_ORDER_REASONS,
  type PricedEngravingType,
  type RingWorkType,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { readSnapshot } from '../../../shared/orders/design-snapshot';
import { lockOrder } from '../../../shared/orders/lock-order';
import { readableCode } from '../../../shared/readable-code';
import { Refusal } from '../../../shared/refusal';
import { chooseJeweler } from '../../../shared/ring-production/choose-jeweler';
import {
  OPEN_WORK,
  type EndedWork,
} from '../../../shared/ring-production/end-production';
import {
  orderedPresetDay,
  type CompletionRules,
} from '../../../shared/ring-production/preset-completion';
import { lockStock } from '../../../shared/stock-levels/hold-stock';
import type { ChangedWork } from '../../shared/application/production-notices';
import { ringBlocks } from '../../shared/domain/ring-blocks';
import { delayOf, promisedDate } from '../../shared/domain/work-dates';
import {
  changeWorkOrder,
  recordWork,
  requireState,
  toChangedWork,
} from '../../shared/infrastructure/change-work-order';
import { madeRings } from '../../shared/infrastructure/made-rings';
import { moveRepair } from '../../shared/infrastructure/repair-claim';
import { readContents } from '../../shared/infrastructure/ring-contents';
import { withNewCode } from '../../../shared/with-new-code';
import {
  dateOf,
  dayOf,
  WITH_RING,
} from '../../shared/infrastructure/work-order-row';
import type {
  WorkOrderRepository,
  WorkOrderTerms,
} from '../application/work-order.repository';

type Input<K extends keyof WorkOrderRepository> = Parameters<
  WorkOrderRepository[K]
>[0];
type Output<K extends keyof WorkOrderRepository> = ReturnType<
  WorkOrderRepository[K]
>;

const WITH_QUOTE = {
  quotes: {
    select: {
      expected_completion_date: true,
      quote_requests: { select: { reviewed_by_user_id: true } },
    },
  },
} satisfies Prisma.ring_itemsInclude;

type LockedRing = Prisma.ring_itemsGetPayload<{ include: typeof WITH_QUOTE }>;

interface RingToGive {
  readonly ringItemId: string;
  /** Undefined: the system. */
  readonly actorUserId?: string;
  readonly now: Date;
}

@Injectable()
export class PrismaWorkOrderRepository implements WorkOrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  assign({
    ringItemId,
    actorUserId,
    now,
    ...terms
  }: Input<'assign'>): Output<'assign'> {
    return this.giveOut({ ringItemId, actorUserId, now }, () =>
      Promise.resolve(terms),
    );
  }

  async assignAlone({
    ringItemId,
    staff,
    rules,
    now,
  }: Input<'assignAlone'>): Output<'assignAlone'> {
    const { work } = await this.giveOut(
      { ringItemId, now },
      async (tx, ring) => {
        // Taken back once, or made again: a Manager looks at it first.
        const before = await tx.work_orders.count({
          where: { ring_item_id: ringItemId },
        });
        if (before > 0) throw new Refusal(WORK_ORDER_REASONS.ALREADY_OPEN);
        const jeweler = await chooseJeweler(
          tx,
          staff,
          ring.quotes?.quote_requests.reviewed_by_user_id,
        );
        if (!jeweler) {
          throw new Refusal(WORK_ORDER_REASONS.JEWELER_NOT_AVAILABLE);
        }
        return {
          jewelerUserId: jeweler.id,
          dueDate:
            dayOf(ring.quotes?.expected_completion_date) ??
            (await presetDay(tx, ring, rules)),
        };
      },
    );
    return work;
  }

  private async giveOut(
    ring: RingToGive,
    decide: (
      tx: Prisma.TransactionClient,
      ring: LockedRing,
    ) => Promise<WorkOrderTerms & { readonly jewelerUserId: string }>,
  ): Output<'assign'> {
    // The order of a ring never changes, so it can be read before the lock.
    const found = await this.prisma.ring_items.findUnique({
      where: { id: ring.ringItemId },
      select: { order_id: true },
    });
    if (!found) throw new Refusal(WORK_ORDER_REASONS.RING_NOT_FOUND);
    return withNewCode(() =>
      this.giveOutAs(newCode(), found.order_id, ring, decide),
    );
  }

  private giveOutAs(
    code: string,
    orderId: string,
    { ringItemId, actorUserId, now }: RingToGive,
    decide: Parameters<PrismaWorkOrderRepository['giveOut']>[1],
  ): Output<'assign'> {
    return this.prisma.$transaction(async (tx) => {
      const { order } = await lockOrder(tx, orderId);
      await lockStock(tx);
      const ring = await tx.ring_items.findUniqueOrThrow({
        where: { id: ringItemId },
        include: WITH_QUOTE,
      });
      const open = await tx.work_orders.findFirst({
        where: { ring_item_id: ringItemId, status: { in: [...OPEN_WORK] } },
      });
      if (open) throw new Refusal(WORK_ORDER_REASONS.ALREADY_OPEN);
      if (order.status !== 'PROCESSING' || ring.status !== 'PREPARING') {
        throw new Refusal(WORK_ORDER_REASONS.RING_NOT_WAITING);
      }
      const contents = (await readContents(tx, [ringItemId])).get(ringItemId);
      const blocks = ringBlocks(contents ?? { parts: [], engravings: [] });
      if (blocks.length > 0) {
        throw new Refusal(WORK_ORDER_REASONS.RING_NOT_READY, blocks);
      }
      const { jewelerUserId, dueDate, instructions, delayReason } =
        await decide(tx, ring);
      const workType: RingWorkType =
        (await madeRings(tx, [ringItemId])).size > 0 ? 'REWORK' : 'PRODUCTION';
      const tellDelayTo = checkDelay({
        promised: promisedDate({
          workType,
          quotedDate: dayOf(ring.quotes?.expected_completion_date),
        }),
        dueDate,
        reason: delayReason,
      });
      const work = await tx.work_orders.create({
        data: {
          work_order_code: code,
          ring_item_id: ringItemId,
          work_type: workType,
          jeweler_user_id: jewelerUserId,
          assigned_by_user_id: actorUserId,
          status: 'ASSIGNED',
          instructions,
          due_date: dateOf(dueDate),
          created_at: now,
          updated_at: now,
        },
        include: WITH_RING,
      });
      const { count } = await tx.ring_items.updateMany({
        where: { id: ringItemId, status: 'PREPARING' },
        data: { status: 'ASSIGNED', updated_at: now },
      });
      if (count === 0) throw new Refusal(WORK_ORDER_REASONS.RING_NOT_WAITING);
      await recordWork(tx, work, 'ORDER_WORK_ASSIGNED', actorUserId, {
        jeweler: [
          null,
          work.users_work_orders_jeweler_user_idTousers.full_name,
        ],
        due_date: [null, dueDate ?? null],
        ...(delayReason && { delay_reason: delayReason }),
      });
      return { work: toChangedWork(work), tellDelayTo };
    });
  }

  change({
    jewelerUserId,
    dueDate,
    instructions,
    delayReason,
    actorUserId,
    now,
    ...input
  }: Input<'change'>): Output<'change'> {
    return changeWorkOrder(this.prisma, input, async (tx, { work }) => {
      requireState(work, ...OPEN_WORK);
      const before = {
        jeweler_user_id: work.jeweler_user_id,
        due_date: dayOf(work.due_date) ?? null,
        instructions: work.instructions,
      };
      const after = {
        jeweler_user_id: jewelerUserId ?? before.jeweler_user_id,
        due_date: dueDate ?? before.due_date,
        instructions:
          instructions === undefined
            ? before.instructions
            : instructions || null,
      };
      const isReassigned = after.jeweler_user_id !== before.jeweler_user_id;
      const isMoved = after.due_date !== before.due_date;
      if (
        !isReassigned &&
        !isMoved &&
        after.instructions === before.instructions
      ) {
        return { work: toChangedWork(work) };
      }
      // During the check nobody works on it: it is decided first who made it (PRO-07).
      if (isReassigned) requireState(work, 'ASSIGNED', 'IN_PROGRESS');
      const quotedDate = dayOf(
        work.ring_items.quotes?.expected_completion_date,
      );
      const isRepair = work.work_type === 'WARRANTY';
      const tellDelayTo =
        isMoved && !isRepair
          ? checkDelay({
              promised: promisedDate({
                workType: work.work_type as RingWorkType,
                dueDate: before.due_date ?? undefined,
                quotedDate,
              }),
              dueDate,
              reason: delayReason,
            })
          : undefined;
      const movedClaim =
        isMoved && isRepair && after.due_date
          ? await moveRepair(tx, work, after.due_date, actorUserId, now)
          : undefined;
      const { count } = await tx.work_orders.updateMany({
        where: { id: work.id, status: work.status },
        data: {
          ...after,
          due_date: after.due_date === null ? null : dateOf(after.due_date),
          updated_at: now,
        },
      });
      if (count === 0) throw new Refusal(WORK_ORDER_REASONS.STATE_CHANGED);
      await recordWork(tx, work, 'ORDER_WORK_CHANGED', actorUserId, {
        ...(isReassigned && {
          jeweler: await namesOf(tx, [
            before.jeweler_user_id,
            after.jeweler_user_id,
          ]),
        }),
        ...(isMoved && { due_date: [before.due_date, after.due_date] }),
        ...(after.instructions !== before.instructions && {
          instructions: [before.instructions, after.instructions],
        }),
        ...(isMoved && delayReason && { delay_reason: delayReason }),
      });
      return {
        work: toChangedWork(work, after.jeweler_user_id),
        takenFrom: isReassigned ? toEndedWork(toChangedWork(work)) : undefined,
        tellDelayTo,
        movedClaim: movedClaim && {
          claim: movedClaim,
          day: after.due_date ?? '',
        },
      };
    });
  }

  resolveIssue({
    note,
    actorUserId,
    now,
    ...input
  }: Input<'resolveIssue'>): Output<'resolveIssue'> {
    return changeWorkOrder(this.prisma, input, async (tx, { work }) => {
      const { count } = await tx.work_orders.updateMany({
        where: { id: work.id, issue_note: { not: null } },
        data: { issue_note: null, updated_at: now },
      });
      if (count === 0) throw new Refusal(WORK_ORDER_REASONS.NO_ISSUE);
      await recordWork(tx, work, 'ORDER_WORK_ISSUE_RESOLVED', actorUserId, {
        issue_note: [work.issue_note, null],
        ...(note && { note }),
      });
      return toChangedWork(work);
    });
  }
}

function newCode(): string {
  return readableCode('WO-');
}

/** What the page of the order says too. A ring with a quote has the day of the quote. */
async function presetDay(
  tx: Prisma.TransactionClient,
  ring: LockedRing,
  rules: CompletionRules,
): Promise<string | undefined> {
  if (readSnapshot(ring.design_snapshot).designType !== 'PRESET') {
    return undefined;
  }
  const deposit = await tx.payments.findFirst({
    where: {
      order_id: ring.order_id,
      payment_type: 'DEPOSIT',
      status: 'SUCCEEDED',
    },
    select: { paid_at: true },
  });
  if (!deposit?.paid_at) return undefined;
  const engravings = await tx.ring_engravings.findMany({
    where: { ring_item_id: ring.id },
    select: { engraving_type: true, confirmed_at: true },
  });
  return orderedPresetDay(
    engravings.map((row) => ({
      engravingType: row.engraving_type as PricedEngravingType,
      confirmedAt: row.confirmed_at ?? undefined,
    })),
    deposit.paid_at,
    rules,
  );
}

/** Gives the day to announce. */
function checkDelay(change: Parameters<typeof delayOf>[0]): string | undefined {
  const { needsReason, tell } = delayOf(change);
  if (needsReason) {
    throw new Refusal(WORK_ORDER_REASONS.DELAY_REASON_REQUIRED, [
      {
        code: PROMISED_DATE,
        message: change.promised ?? '',
        field: 'delayReason',
      },
    ]);
  }
  return tell;
}

async function namesOf(
  tx: Prisma.TransactionClient,
  userIds: readonly string[],
): Promise<string[]> {
  const users = await tx.users.findMany({
    where: { id: { in: [...userIds] } },
    select: { id: true, full_name: true },
  });
  return userIds.map(
    (userId) => users.find(({ id }) => id === userId)?.full_name ?? '',
  );
}

function toEndedWork(work: ChangedWork): EndedWork {
  const { workOrderId, workOrderCode, jewelerUserId } = work;
  return { workOrderId, workOrderCode, jewelerUserId };
}
