import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parseVerifiedActor, requireCustomerIdentity } from '@app/common';
import {
  LOCK_ORDER_CONFIRMATIONS,
  type LockOrderConfirmations,
} from './lock-order-confirmations.port';
import { createHash } from 'node:crypto';
import { isUUID } from 'class-validator';
import type {
  CreateProductionLockRequest,
  GetWorkOrderStartProofRequest,
  GetProductionLockRequest,
  ProductionLockDetail,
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

@Injectable()
export class ReadProductionLockUseCase {
  constructor(
    @Inject(PRODUCTION_LOCK_REPOSITORY)
    private readonly repository: ProductionLockRepository,
    @Inject(LOCK_ORDER_CONFIRMATIONS)
    private readonly confirmations: LockOrderConfirmations,
  ) {}

  async execute(
    request: GetProductionLockRequest,
  ): Promise<ProductionLockDetail> {
    requireCustomerIdentity(parseVerifiedActor(request.actor));
    if (!isUUID(request.orderId))
      throw new BadRequestException('Invalid order id');
    const { confirmations, productionBlock } =
      await this.confirmations.list(request);
    let lock: Awaited<ReturnType<ProductionLockRepository['readActive']>>;
    try {
      lock = await this.repository.readActive(request.orderId);
    } catch (error: unknown) {
      const active = confirmations.find(({ status }) => status === 'ACTIVE');
      if (error instanceof NotFoundException && active && productionBlock) {
        // Confirmed but not locked yet (G06.3a): say why instead of a bare 404.
        return {
          orderId: request.orderId,
          lockId: '',
          lockVersion: 0,
          status: 'NOT_LOCKED',
          lockedAt: '',
          finalConfirmationId: active.id,
          quoteId: active.quoteId,
          items: [],
          blockedReason: productionBlock.reason,
          blockedCode: productionBlock.code,
        };
      }
      throw error;
    }
    const confirmation = confirmations.find(
      ({ id, status }) =>
        id === lock.finalConfirmationId && status === 'ACTIVE',
    );
    if (!confirmation) throw new NotFoundException('Production Lock not found');
    return { ...lock, quoteId: confirmation.quoteId };
  }
}
