import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  WORK_ORDER_LIMITS,
  WORK_ORDER_REASONS,
  type PaginatedGrpcResult,
  type WorkOrderAssignRequest,
  type WorkOrderChangeRequest,
  type WorkOrderDetail,
  type WorkOrderListRequest,
  type WorkOrderNoteRequest,
  type WorkOrderRequest,
  type WorkOrderSummary,
} from '@app/contracts';
import { StaffDirectory } from '../../../shared/iam-grpc/staff-directory';
import { Refusal } from '../../../shared/refusal';
import { WithdrawnWorkNotices } from '../../../shared/ring-production/withdrawn-work-notices';
import { vietnamDate } from '../../../shared/vietnam-day';
import { ProductionNotices } from '../../shared/application/production-notices';
import {
  readDueDate,
  readNote,
  refused,
  requireId,
  requireWorkOrderId,
} from '../../shared/application/work-order-input';
import { answerWork } from '../../shared/application/work-order-refusals';
import {
  readState,
  WorkOrderViews,
} from '../../shared/application/work-order-views';
import {
  WORK_ORDER_REPOSITORY,
  type WorkOrderRepository,
  type WorkOrderTerms,
} from './work-order.repository';

/** The Gateway has checked `production.assign`; looking is allowed with `production.qc` too. */
@Injectable()
export class WorkOrdersUseCases {
  constructor(
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly workOrders: WorkOrderRepository,
    private readonly views: WorkOrderViews,
    private readonly staff: StaffDirectory,
    private readonly notices: ProductionNotices,
    private readonly withdrawn: WithdrawnWorkNotices,
  ) {}

  list(
    request: WorkOrderListRequest,
  ): Promise<PaginatedGrpcResult<WorkOrderSummary>> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { jewelerUserId, pagination, overdue } = request;
    const search = request.search?.trim();
    if (
      (jewelerUserId && !isUUID(jewelerUserId)) ||
      (search && search.length > WORK_ORDER_LIMITS.SEARCH_LENGTH)
    ) {
      throw new BadRequestException('Invalid filter');
    }
    return this.views.page(
      {
        status: readState(request.status),
        jewelerUserId: jewelerUserId || undefined,
        lateOn: overdue ? vietnamDate(new Date()) : undefined,
        search: search || undefined,
      },
      pagination,
      true,
    );
  }

  get({ actor, workOrderId }: WorkOrderRequest): Promise<WorkOrderDetail> {
    requireUserActor(parseVerifiedActor(actor));
    return answerWork(() => this.views.staffDetail(workOrderId));
  }

  assign(request: WorkOrderAssignRequest): Promise<WorkOrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const now = new Date();
    return answerWork(async () => {
      const terms = readTerms(request, now);
      const ringItemId = requireId(
        request.ringItemId,
        WORK_ORDER_REASONS.RING_NOT_FOUND,
      );
      const { work, tellDelayTo } = await this.workOrders.assign({
        ...terms,
        instructions: terms.instructions || undefined,
        ringItemId,
        jewelerUserId: await this.requireJeweler(request.jewelerUserId),
        actorUserId: userId,
        now,
      });
      this.notices.assigned(work, now);
      if (tellDelayTo) this.notices.delayed(work, tellDelayTo);
      return this.views.staffDetail(work.workOrderId);
    });
  }

  change(request: WorkOrderChangeRequest): Promise<WorkOrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const now = new Date();
    return answerWork(async () => {
      const { jewelerUserId } = request;
      const { work, takenFrom, tellDelayTo, movedClaim } =
        await this.workOrders.change({
          ...readTerms(request, now),
          workOrderId: requireWorkOrderId(request.workOrderId),
          jewelerUserId: jewelerUserId
            ? await this.requireJeweler(jewelerUserId)
            : undefined,
          actorUserId: userId,
          now,
        });
      if (movedClaim) {
        this.notices.repairMoved(movedClaim.claim, movedClaim.day);
      }
      if (takenFrom) {
        this.withdrawn.givenToAnother(takenFrom, now);
        this.notices.assigned(work, now);
      }
      if (tellDelayTo) this.notices.delayed(work, tellDelayTo);
      return this.views.staffDetail(work.workOrderId);
    });
  }

  resolveIssue(request: WorkOrderNoteRequest): Promise<WorkOrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const now = new Date();
    return answerWork(async () => {
      const note = readNote('note', request.note);
      const work = await this.workOrders.resolveIssue({
        workOrderId: requireWorkOrderId(request.workOrderId),
        note,
        actorUserId: userId,
        now,
      });
      this.notices.issueResolved(work, note, now);
      return this.views.staffDetail(work.workOrderId);
    });
  }

  /** IAM is asked before the transaction: nothing stays locked while it answers. */
  private async requireJeweler(userId: string): Promise<string> {
    const jeweler = userId.toLowerCase();
    const active = await this.staff.activeUserIds('JEWELER');
    if (!active.includes(jeweler)) {
      throw new Refusal(WORK_ORDER_REASONS.JEWELER_NOT_AVAILABLE);
    }
    return jeweler;
  }
}

/** Empty instructions stay: they remove what was there. */
function readTerms(
  {
    dueDate,
    instructions,
    delayReason,
  }: Pick<WorkOrderChangeRequest, 'dueDate' | 'instructions' | 'delayReason'>,
  now: Date,
): WorkOrderTerms {
  const terms = {
    dueDate: readDueDate(dueDate, now),
    instructions:
      instructions === undefined
        ? undefined
        : (readNote(
            'instructions',
            instructions,
            WORK_ORDER_LIMITS.INSTRUCTIONS_LENGTH,
          ) ?? ''),
    delayReason: readNote('delayReason', delayReason),
  };
  if (terms.delayReason && !terms.dueDate) {
    throw refused('delayReason', 'chỉ dùng khi đổi ngày hoàn thành');
  }
  return terms;
}
