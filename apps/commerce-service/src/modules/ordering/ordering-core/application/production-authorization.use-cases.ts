import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { isUUID } from 'class-validator';
import type {
  CreateProductionLockRequest,
  GetWorkOrderStartProofRequest,
  MarkOrderProductionStartedRequest,
  ProductionBlock,
  ProductionLockProof,
  WorkOrderStartProof,
} from '@app/contracts';
import {
  PRODUCTION_AUTHORIZATION_REPOSITORY,
  StockUnavailableForLock,
  type AuthorizationCandidate,
  type LockRetryClaim,
  type LockStockShortage,
  type ProductionAuthorizationRepository,
} from './production-authorization.repository';

export const OPERATIONS_PRODUCTION_PROOFS = Symbol(
  'OPERATIONS_PRODUCTION_PROOFS',
);

export interface OperationsProductionProofs {
  createLock(
    request: CreateProductionLockRequest,
  ): Promise<ProductionLockProof>;
  getWorkOrderStart(
    request: GetWorkOrderStartProofRequest,
  ): Promise<WorkOrderStartProof>;
}

@Injectable()
export class ProductionAuthorizationUseCases {
  private readonly logger = new Logger(ProductionAuthorizationUseCases.name);

  constructor(
    @Inject(PRODUCTION_AUTHORIZATION_REPOSITORY)
    private readonly repository: ProductionAuthorizationRepository,
    @Inject(OPERATIONS_PRODUCTION_PROOFS)
    private readonly operations: OperationsProductionProofs,
  ) {}

  async afterConfirmation(
    orderId: string,
    finalConfirmationId: string,
    status: string,
  ): Promise<string> {
    if (status !== 'AWAITING_FINAL_CONFIRMATION') return status;
    try {
      const context = await this.repository.getCandidate(
        orderId,
        finalConfirmationId,
      );
      if (context.status !== status) return context.status;
      return await this.createAndApplyLock(orderId, context);
    } catch (error: unknown) {
      if (
        !(error instanceof ServiceUnavailableException) &&
        !(error instanceof ConflictException)
      )
        throw error;
      this.logger.warn(
        `Production authorization pending for order ${orderId} (${error.getStatus()})`,
      );
      return status;
    }
  }

  async afterPaidMilestone(orderId: string, claimId: string): Promise<void> {
    const context = await this.repository.getPaidMilestoneCandidate(
      orderId,
      claimId,
    );
    if (context) await this.createAndApplyLock(orderId, context);
  }

  private async createAndApplyLock(
    orderId: string,
    context: AuthorizationCandidate,
  ) {
    const { finalConfirmationId } = context;
    const { finalQuoteId, invalidatedConfirmationIds } = context;
    const items = context.items.map(({ ringItemId, ringItemVersionId }) => ({
      ringItemId,
      ringItemVersionId,
    }));
    const versions = items
      .map(({ ringItemId, ringItemVersionId }) => [
        ringItemId,
        ringItemVersionId,
      ])
      .sort((a, b) => a[0].localeCompare(b[0]));
    const digest = createHash('sha256')
      .update(
        JSON.stringify([orderId, finalQuoteId, finalConfirmationId, versions]),
      )
      .digest('hex');
    const shortages = await this.repository.findLockStockShortages(
      orderId,
      context,
    );
    if (shortages.length) throw new StockUnavailableForLock(shortages);
    const proof = await this.operations.createLock({
      orderId,
      finalQuoteId,
      finalConfirmationId,
      items,
      digest,
      invalidatedConfirmationIds,
    });
    const proofVersions = new Map(
      proof.items?.map((item) => [item.ringItemId, item.ringItemVersionId]),
    );
    if (
      !isUUID(proof.lockId) ||
      proof.orderId !== orderId ||
      proof.finalConfirmationId !== finalConfirmationId ||
      proof.digest !== digest ||
      proof.items?.length !== items.length ||
      proofVersions.size !== items.length ||
      items.some(
        (item) => proofVersions.get(item.ringItemId) !== item.ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'Production Lock proof does not match the confirmation',
      );
    }
    return await this.repository.authorize(orderId, context);
  }

  /**
   * G06.3a. Why an All-NONE order that is confirmed has no Production Lock yet. Nothing is
   * recorded: the authorization preconditions are re-read. A failing precondition is CONFLICT
   * (its message is the code); when they hold, the lock call is simply pending or failed
   * transiently: RETRYING.
   */
  async blockedReason(orderId: string): Promise<ProductionBlock | undefined> {
    const { status, finalConfirmationId } =
      await this.repository.getContext(orderId);
    if (status !== 'AWAITING_FINAL_CONFIRMATION' || !finalConfirmationId) {
      return undefined;
    }
    try {
      const context = await this.repository.getCandidate(
        orderId,
        finalConfirmationId,
      );
      const shortages = await this.repository.findLockStockShortages(
        orderId,
        context,
      );
      if (shortages.length) {
        return { reason: 'CONFLICT', code: 'STOCK_UNAVAILABLE' };
      }
      return { reason: 'RETRYING', code: 'PRODUCTION_LOCK_PENDING' };
    } catch (error: unknown) {
      if (error instanceof ConflictException) {
        return { reason: 'CONFLICT', code: error.message };
      }
      return undefined;
    }
  }

  /**
   * Items still short for an order that waits for its Production Lock; empty when the order
   * is not waiting, is already locked, or its confirmation is not usable (computed on read).
   */
  async currentStockShortages(orderId: string): Promise<LockStockShortage[]> {
    try {
      const context = await this.repository.getContext(orderId);
      if (
        !['AWAITING_FINAL_CONFIRMATION', 'AWAITING_P1', 'AWAITING_P2'].includes(
          context.status,
        )
      )
        return [];
      return await this.repository.findLockStockShortages(orderId, context);
    } catch (error: unknown) {
      if (error instanceof ConflictException) return [];
      throw error;
    }
  }

  claimLockRetry(orderId: string): Promise<LockRetryClaim> {
    if (!isUUID(orderId)) throw new BadRequestException('Invalid order id');
    return this.repository.claimLockRetry(orderId);
  }

  async getContext(orderId: string) {
    if (!isUUID(orderId)) throw new BadRequestException('Invalid order id');
    const { status, finalConfirmationId, finalQuoteId, items, orderNumber } =
      await this.repository.getContext(orderId);
    return { status, finalConfirmationId, finalQuoteId, items, orderNumber };
  }

  async markStarted(request: MarkOrderProductionStartedRequest) {
    if (!isUUID(request.orderId) || !isUUID(request.workOrderId))
      throw new BadRequestException('Invalid work order or order id');
    const proof = await this.operations.getWorkOrderStart(request);
    if (
      proof.orderId !== request.orderId ||
      proof.workOrderId !== request.workOrderId ||
      !isUUID(proof.lockId)
    ) {
      throw new ConflictException('Work Order start proof does not match');
    }
    return {
      orderId: request.orderId,
      status: await this.repository.markStarted(proof),
    };
  }
}
