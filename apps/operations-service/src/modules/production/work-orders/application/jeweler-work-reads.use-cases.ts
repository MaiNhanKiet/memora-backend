import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  ListWorkOrderHistoryRequest,
  ListWorkOrderHistoryResponse,
  VerifiedActor,
  WorkOrderHistoryDetail,
  WorkOrderMaterials,
} from '@app/contracts';
import {
  JEWELER_WORK_READS,
  WORK_ORDER_HISTORY_DAYS,
  type JewelerWorkReadsRepository,
} from './jeweler-work-reads.repository';
import { mergeMaterialLines } from './jeweler-work-readback';
import {
  PRODUCTION_MATERIALS,
  type ProductionMaterials,
} from './work-order.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Plan C J-01 and J-03: read-only views of the signed-in jeweler's own Work Orders. */
@Injectable()
export class JewelerWorkReadsUseCases {
  constructor(
    @Inject(JEWELER_WORK_READS)
    private readonly reads: JewelerWorkReadsRepository,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
  ) {}

  /**
   * J-01: plan, allocations (additional ones included), consumption and shortage reports of the
   * current attempt. Stock levels are never shown. A Commerce failure fails the read (503).
   */
  async materialsOf(
    workOrderId: string,
    actor: VerifiedActor,
    jewelerId: string,
  ): Promise<WorkOrderMaterials> {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    const scope = await this.reads.findMaterialScope(workOrderId, jewelerId);
    const { materials } = await this.materials.listAttemptMaterials({
      actor,
      orderId: scope.orderId,
      ringItemId: scope.ringItemId,
      attemptId: scope.attemptId,
    });
    return {
      workOrderId: scope.workOrderId,
      attemptId: scope.attemptId,
      materials: mergeMaterialLines(scope.planned, materials ?? []),
      shortageReports: scope.shortageReports,
    };
  }

  /** J-03: the jeweler's Work Orders of the last 90 days, newest first. */
  history(
    { page, limit }: Pick<ListWorkOrderHistoryRequest, 'page' | 'limit'>,
    jewelerId: string,
    now = new Date(),
  ): Promise<ListWorkOrderHistoryResponse> {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException('Invalid Work Order history page');
    }
    return this.reads.listHistory(jewelerId, historySince(now), page, limit);
  }

  /** J-03: one Work Order of the history, with only what the jeweler did. */
  historyDetail(
    workOrderId: string,
    jewelerId: string,
    now = new Date(),
  ): Promise<WorkOrderHistoryDetail> {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    return this.reads.getHistory(workOrderId, jewelerId, historySince(now));
  }
}

export function historySince(now: Date): Date {
  return new Date(now.getTime() - WORK_ORDER_HISTORY_DAYS * DAY_MS);
}
