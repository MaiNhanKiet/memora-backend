import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  FINAL_QC_QUEUE_STATUSES,
  type ApplyFinalQcDispositionRequest,
  type GetOrderFinalQcProofRequest,
  type ListFinalQcQueueRequest,
  type RecordFinalQcRequest,
} from '@app/contracts';
import { CommerceOrderMilestonesClient } from '../../../../grpc/commerce-order-milestones.client';
import { WorkOrderPlanningUseCases } from '../../work-orders/application/work-order-planning.use-cases';
import {
  FINAL_QC_REPOSITORY,
  type FinalQcDispositionInput,
  type FinalQcRepository,
  type FinalQcTarget,
} from './final-qc.repository';

@Injectable()
export class FinalQcUseCases {
  constructor(
    @Inject(FINAL_QC_REPOSITORY) private readonly repository: FinalQcRepository,
    private readonly orders: CommerceOrderMilestonesClient,
    private readonly workOrders: WorkOrderPlanningUseCases,
  ) {}

  queue({
    orderId,
    page,
    limit,
    status = 'AWAITING_QC',
  }: ListFinalQcQueueRequest) {
    if (
      (orderId !== undefined && !isUUID(orderId)) ||
      !FINAL_QC_QUEUE_STATUSES.includes(status) ||
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException('Invalid Final QC queue filters');
    }
    return this.repository.queue(orderId, page, limit, status);
  }

  async record(
    { attemptId, workOrderId, result, checklist, notes }: RecordFinalQcRequest,
    reviewerId: string,
  ) {
    if (
      !isUUID(attemptId) ||
      (workOrderId !== undefined && !isUUID(workOrderId)) ||
      (result !== 'PASS' && result !== 'FAIL')
    ) {
      throw new BadRequestException('Invalid Final QC attempt or result');
    }
    const marks = [
      checklist?.design,
      checklist?.gemstone,
      checklist?.size,
      checklist?.finishing,
      checklist?.safety,
    ];
    if (
      marks.some((value) => typeof value !== 'boolean') ||
      (result === 'PASS') !== marks.every((value) => value === true) ||
      (notes?.length ?? 0) > 1000
    ) {
      throw new BadRequestException(
        'Final QC result must match the completed checklist',
      );
    }
    const target = await this.repository.findTarget(attemptId);
    const order = await this.getLockedOrder(target);
    const qcResultId = await this.repository.record(
      {
        attemptId,
        workOrderId: workOrderId?.toLowerCase(),
        reviewerId,
        result,
        checklist,
        notes: notes?.trim() || undefined,
      },
      target,
      order.status === 'IN_PRODUCTION',
    );
    const proof = await this.repository.getProof(
      target.orderId,
      target.finalConfirmationId,
    );
    const orderStatus = proof.ready
      ? (
          await this.orders.markReady({
            orderId: target.orderId,
            finalConfirmationId: target.finalConfirmationId,
          })
        ).status
      : order.status;
    return { qcResultId, result, orderStatus };
  }

  async applyDisposition(
    {
      qcResultId,
      disposition,
      stepId,
      reason,
      actor,
    }: ApplyFinalQcDispositionRequest,
    managerId: string,
  ) {
    const normalizedReason = reason?.trim();
    if (
      !isUUID(qcResultId) ||
      !normalizedReason ||
      normalizedReason.length > 1000
    ) {
      throw new BadRequestException('Invalid Final QC disposition or reason');
    }
    const input: FinalQcDispositionInput = {
      qcResultId: qcResultId.toLowerCase(),
      managerId,
      reason: normalizedReason,
    };
    if (
      disposition === 'REWORK' &&
      typeof stepId === 'string' &&
      isUUID(stepId)
    ) {
      const target = await this.repository.findDispositionTarget(
        input.qcResultId,
      );
      const order = await this.getLockedOrder(target);
      return this.repository.applyDisposition(
        { ...input, stepId: stepId.toLowerCase() },
        target,
        order.status === 'IN_PRODUCTION',
      );
    }
    if (disposition !== 'REMAKE' || stepId !== undefined) {
      throw new BadRequestException(
        'REWORK requires a step ID and REMAKE cannot specify one',
      );
    }

    const target = await this.repository.findDispositionTarget(
      input.qcResultId,
    );
    const [order, production] = await Promise.all([
      this.getLockedOrder(target),
      this.orders.getProductionContext(target.orderId),
    ]);
    const ring = production.items?.find(
      (item) =>
        item.ringItemId === target.ringItemId &&
        item.ringItemVersionId === target.ringItemVersionId,
    );
    if (
      production.finalConfirmationId !== target.finalConfirmationId ||
      !ring ||
      ring.gemstones?.some((gem) => gem.certifiedGemstoneId)
    ) {
      throw new ConflictException(
        'Remake requires a confirmed ring with a blank and ordinary stones only',
      );
    }

    const preparation = await this.workOrders.prepareRemake(
      target.orderId,
      target.finalConfirmationId,
      target.attemptId,
      ring,
    );
    const decision = await this.repository.beginRemake(
      input,
      target,
      preparation.sourceWorkOrderId,
      order.status === 'IN_PRODUCTION' && production.status === 'IN_PRODUCTION',
    );
    let work = decision.workOrder;
    if (!work) {
      const planned = await this.workOrders.planRemake(
        preparation,
        decision.newAttemptId,
        input.qcResultId,
        actor,
        decision.managerId,
      );
      work = { id: planned.workOrderId, status: planned.status };
    }
    return {
      qcResultId: input.qcResultId,
      disposition: 'REMAKE' as const,
      attemptId: target.attemptId,
      newAttemptId: decision.newAttemptId,
      workOrderId: work.id,
      workOrderStatus: work.status,
    };
  }

  private async getLockedOrder(target: FinalQcTarget) {
    const order = await this.orders.getContext(target.orderId);
    if (
      !order.allNone ||
      order.fulfillmentMode !== 'PICKUP' ||
      order.finalConfirmationId !== target.finalConfirmationId ||
      !order.items?.some(
        (item) =>
          item.ringItemId === target.ringItemId &&
          item.ringItemVersionId === target.ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'Final QC target does not match a confirmed All-NONE pickup order',
      );
    }
    return order;
  }

  getProof({ orderId, finalConfirmationId }: GetOrderFinalQcProofRequest) {
    if (!isUUID(orderId) || !isUUID(finalConfirmationId)) {
      throw new BadRequestException('Invalid Final QC proof query');
    }
    return this.repository.getProof(orderId, finalConfirmationId);
  }
}
