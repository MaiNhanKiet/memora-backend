import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  ListWorkOrderHistoryRequest,
  ListWorkOrderHistoryResponse,
  VerifiedActor,
  WorkOrderHistoryDetail,
  WorkOrderHistoryItem,
  WorkOrderMaterials,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
import { qcEvidenceViews } from './qc-evidence-views';
import {
  JEWELER_WORK_READS,
  WORK_ORDER_HISTORY_DAYS,
  type HistoryItemRecord,
  type JewelerWorkReadsRepository,
} from './jeweler-work-reads.repository';
import {
  orderLabels,
  productionContextsOf,
} from './work-order-planning.use-cases';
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
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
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

  /**
   * J-03: the jeweler's Work Orders of the last 90 days, newest first. J-BE-06: each item also
   * carries the Commerce labels (one context read per distinct order of the page, best effort).
   */
  async history(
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
    const result = await this.reads.listHistory(
      jewelerId,
      historySince(now),
      page,
      limit,
    );
    return { ...result, items: await this.labelled(result.items) };
  }

  /** J-03: one Work Order of the history, with only what the jeweler did. */
  async historyDetail(
    workOrderId: string,
    jewelerId: string,
    now = new Date(),
  ): Promise<WorkOrderHistoryDetail> {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    const detail = await this.reads.getHistory(
      workOrderId,
      jewelerId,
      historySince(now),
    );
    const [workOrder] = await this.labelled([detail.workOrder]);
    // J-BE-08: presigned photos of each visible round; internal keys never leave the service.
    const qcRounds = await Promise.all(
      detail.qcRounds.map(async ({ storedEvidence, ...round }) => {
        const evidence = await qcEvidenceViews(this.storage, storedEvidence);
        return evidence ? { ...round, evidence } : round;
      }),
    );
    return { ...detail, workOrder, qcRounds };
  }

  /** J-BE-06: order number and catalog names of the package's ring version; internal id dropped. */
  private async labelled(
    items: readonly HistoryItemRecord[],
  ): Promise<WorkOrderHistoryItem[]> {
    const contexts = await productionContextsOf(
      this.orders,
      items.map((item) => item.orderId),
    );
    const labels = orderLabels(contexts);
    return items.map(({ ringItemVersionId, ...item }) => ({
      ...item,
      ...(ringItemVersionId &&
        labels({
          orderId: item.orderId,
          ringItemId: item.ringItemId,
          ringItemVersionId,
        })),
    }));
  }
}

export function historySince(now: Date): Date {
  return new Date(now.getTime() - WORK_ORDER_HISTORY_DAYS * DAY_MS);
}
