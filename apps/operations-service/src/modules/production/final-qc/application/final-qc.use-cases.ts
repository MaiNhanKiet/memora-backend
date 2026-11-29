import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  GetOrderFinalQcProofRequest,
  ListFinalQcQueueRequest,
  RecordFinalQcRequest,
} from '@app/contracts';
import { CommerceOrderMilestonesClient } from '../../../../grpc/commerce-order-milestones.client';
import {
  FINAL_QC_REPOSITORY,
  type FinalQcRepository,
} from './final-qc.repository';

@Injectable()
export class FinalQcUseCases {
  constructor(
    @Inject(FINAL_QC_REPOSITORY) private readonly repository: FinalQcRepository,
    private readonly orders: CommerceOrderMilestonesClient,
  ) {}

  queue({ orderId, page, limit }: ListFinalQcQueueRequest) {
    if (
      (orderId !== undefined && !isUUID(orderId)) ||
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException('Invalid Final QC queue filters');
    }
    return this.repository.queue(orderId, page, limit);
  }

  async record(
    { attemptId, result, checklist, notes }: RecordFinalQcRequest,
    reviewerId: string,
  ) {
    if (!isUUID(attemptId) || (result !== 'PASS' && result !== 'FAIL')) {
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
    const qcResultId = await this.repository.record(
      {
        attemptId,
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

  getProof({ orderId, finalConfirmationId }: GetOrderFinalQcProofRequest) {
    if (!isUUID(orderId) || !isUUID(finalConfirmationId)) {
      throw new BadRequestException('Invalid Final QC proof query');
    }
    return this.repository.getProof(orderId, finalConfirmationId);
  }
}
