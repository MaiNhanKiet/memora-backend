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
import {
  FINAL_QC_REPOSITORY,
  type FinalQcRepository,
  type FinalQcTarget,
} from './final-qc.repository';

@Injectable()
export class FinalQcUseCases {
  constructor(
    @Inject(FINAL_QC_REPOSITORY) private readonly repository: FinalQcRepository,
    private readonly orders: CommerceOrderMilestonesClient,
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
    { qcResultId, disposition, stepId, reason }: ApplyFinalQcDispositionRequest,
    managerId: string,
  ) {
    const normalizedReason = reason?.trim();
    if (
      !isUUID(qcResultId) ||
      disposition !== 'REWORK' ||
      !isUUID(stepId) ||
      !normalizedReason ||
      normalizedReason.length > 1000
    ) {
      throw new BadRequestException(
        'Invalid Final QC disposition, step or reason',
      );
    }
    const sourceId = qcResultId.toLowerCase();
    const target = await this.repository.findDispositionTarget(sourceId);
    const order = await this.getLockedOrder(target);
    return this.repository.applyDisposition(
      {
        qcResultId: sourceId,
        managerId,
        stepId: stepId.toLowerCase(),
        reason: normalizedReason,
      },
      target,
      order.status === 'IN_PRODUCTION',
    );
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
