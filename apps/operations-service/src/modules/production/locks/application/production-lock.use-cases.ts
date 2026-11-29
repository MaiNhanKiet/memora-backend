import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { isUUID } from 'class-validator';
import type {
  CreateProductionLockRequest,
  GetWorkOrderStartProofRequest,
} from '@app/contracts';
import {
  PRODUCTION_LOCK_REPOSITORY,
  type ProductionLockRepository,
} from './production-lock.repository';

@Injectable()
export class ProductionLockUseCases {
  constructor(
    @Inject(PRODUCTION_LOCK_REPOSITORY)
    private readonly repository: ProductionLockRepository,
  ) {}

  create(request: CreateProductionLockRequest) {
    const {
      orderId,
      finalQuoteId,
      finalConfirmationId,
      items,
      invalidatedConfirmationIds = [],
    } = request;
    const ids = [
      orderId,
      finalQuoteId,
      finalConfirmationId,
      ...invalidatedConfirmationIds,
    ];
    if (
      !items?.length ||
      items.length > 2 ||
      new Set(items.map((item) => item.ringItemId)).size !== items.length ||
      !ids.every((id) => isUUID(id)) ||
      invalidatedConfirmationIds.includes(finalConfirmationId) ||
      !items.every(
        (item) => isUUID(item.ringItemId) && isUUID(item.ringItemVersionId),
      )
    ) {
      throw new BadRequestException('Invalid production lock request');
    }
    const versions = items
      .map((item) => [item.ringItemId, item.ringItemVersionId])
      .sort((a, b) => a[0].localeCompare(b[0]));
    const digest = createHash('sha256')
      .update(
        JSON.stringify([orderId, finalQuoteId, finalConfirmationId, versions]),
      )
      .digest('hex');
    if (digest !== request.digest)
      throw new BadRequestException('Production lock digest is invalid');
    return this.repository.create(request);
  }

  getWorkOrderStartProof(request: GetWorkOrderStartProofRequest) {
    if (!isUUID(request.orderId) || !isUUID(request.workOrderId))
      throw new BadRequestException('Invalid Work Order proof request');
    return this.repository.getWorkOrderStartProof(request);
  }
}
