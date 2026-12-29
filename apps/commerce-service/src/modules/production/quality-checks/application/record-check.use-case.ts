import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  QC_RESULTS,
  type QcCheckRequest,
  type WorkOrderDetail,
} from '@app/contracts';
import { ProductionNotices } from '../../shared/application/production-notices';
import {
  readNote,
  refused,
  requireNote,
} from '../../shared/application/work-order-input';
import { answerWork } from '../../shared/application/work-order-refusals';
import { WorkOrderViews } from '../../shared/application/work-order-views';
import { readChecklist } from './checklist';
import {
  QUALITY_CHECK_REPOSITORY,
  type QualityCheckRepository,
} from './quality-check.repository';

/** A person who did not make the ring says whether it is good. The Gateway has checked `production.qc`. */
@Injectable()
export class RecordCheckUseCase {
  constructor(
    @Inject(QUALITY_CHECK_REPOSITORY)
    private readonly checks: QualityCheckRepository,
    private readonly views: WorkOrderViews,
    private readonly notices: ProductionNotices,
  ) {}

  execute(request: QcCheckRequest): Promise<WorkOrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { result } = request;
    return answerWork(async () => {
      if (!QC_RESULTS.includes(result)) {
        throw refused('result', 'phải là PASSED hoặc FAILED');
      }
      const note =
        result === 'FAILED'
          ? requireNote('note', request.note)
          : readNote('note', request.note);
      const stored = await this.views.require(request.workOrderId);
      const { work, checkId, orderReady, repaired } = await this.checks.record({
        workOrderId: stored.id,
        result,
        checklist: readChecklist(stored, result, request.checklist),
        note,
        checkedByUserId: userId,
        now: new Date(),
      });
      if (result === 'FAILED') this.notices.checkFailed(work, checkId);
      if (repaired) this.notices.repairReady(repaired);
      if (orderReady) this.notices.orderReady(work, orderReady.remainingVnd);
      return this.views.staffDetail(stored.id);
    });
  }
}
