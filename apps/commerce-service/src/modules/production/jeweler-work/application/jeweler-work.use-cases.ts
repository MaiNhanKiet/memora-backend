import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import type {
  OwnWorkOrderListRequest,
  PaginatedGrpcResult,
  WorkOrderDetail,
  WorkOrderNoteRequest,
  WorkOrderRequest,
  WorkOrderSummary,
} from '@app/contracts';
import { ProductionNotices } from '../../shared/application/production-notices';
import {
  requireNote,
  requireWorkOrderId,
} from '../../shared/application/work-order-input';
import { answerWork } from '../../shared/application/work-order-refusals';
import {
  readState,
  WorkOrderViews,
} from '../../shared/application/work-order-views';
import {
  JEWELER_WORK_REPOSITORY,
  type JewelerWorkRepository,
} from './jeweler-work.repository';

/** Always the work of the caller. The Gateway has checked `production.execute`. */
@Injectable()
export class JewelerWorkUseCases {
  constructor(
    @Inject(JEWELER_WORK_REPOSITORY)
    private readonly work: JewelerWorkRepository,
    private readonly views: WorkOrderViews,
    private readonly notices: ProductionNotices,
  ) {}

  list({
    actor,
    status,
    pagination,
  }: OwnWorkOrderListRequest): Promise<PaginatedGrpcResult<WorkOrderSummary>> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    return this.views.page(
      { status: readState(status), jewelerUserId: userId },
      pagination,
      false,
    );
  }

  get({ actor, workOrderId }: WorkOrderRequest): Promise<WorkOrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    return answerWork(() => this.views.jewelerDetail(workOrderId, userId));
  }

  start(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.change(request, async (own) => {
      const { work, isFirstOfOrder } = await this.work.start(own);
      if (isFirstOfOrder) this.notices.orderStarted(work);
    });
  }

  reportIssue(request: WorkOrderNoteRequest): Promise<WorkOrderDetail> {
    return this.change(request, async (own) => {
      const note = requireNote('note', request.note);
      const work = await this.work.reportIssue({ ...own, note });
      if (work) this.notices.issueReported(work, own.now);
    });
  }

  complete(request: WorkOrderRequest): Promise<WorkOrderDetail> {
    return this.change(request, async (own) => {
      const work = await this.work.complete(own);
      if (work) this.notices.waitsForCheck(work, own.now);
    });
  }

  private change(
    { actor, workOrderId }: WorkOrderRequest,
    work: (own: {
      readonly workOrderId: string;
      readonly jewelerUserId: string;
      readonly now: Date;
    }) => Promise<void>,
  ): Promise<WorkOrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    return answerWork(async () => {
      await work({
        workOrderId: requireWorkOrderId(workOrderId),
        jewelerUserId: userId,
        now: new Date(),
      });
      return this.views.jewelerDetail(workOrderId, userId);
    });
  }
}
