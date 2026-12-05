import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  CompleteOrderAfterHandoverRequest,
  GetFullOrderHandoverForRingItemResponse,
  GetOrderFinalQcProofResponse,
  GetPickupOrderContextRequest,
  GetSoldRingEntitlementContextRequest,
  MarkOrderReadyForHandoverRequest,
} from '@app/contracts';
import {
  ORDER_HANDOVER_REPOSITORY,
  type OrderHandoverRepository,
} from './order-handover.repository';

export const OPERATIONS_ORDER_PROOFS = Symbol('OPERATIONS_ORDER_PROOFS');

export interface OperationsOrderProofs {
  getFinalQc(
    request: MarkOrderReadyForHandoverRequest,
  ): Promise<GetOrderFinalQcProofResponse>;
  getHandover(
    request: CompleteOrderAfterHandoverRequest,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
}

@Injectable()
export class OrderHandoverUseCases {
  constructor(
    @Inject(ORDER_HANDOVER_REPOSITORY)
    private readonly repository: OrderHandoverRepository,
    @Inject(OPERATIONS_ORDER_PROOFS)
    private readonly proofs: OperationsOrderProofs,
  ) {}

  getContext({ orderId }: GetPickupOrderContextRequest) {
    this.validateIds(orderId);
    return this.repository.getContext(orderId);
  }

  getDeliveryContext(orderId: string) {
    this.validateIds(orderId);
    return this.repository.getDeliveryContext(orderId);
  }

  getSoldRingEntitlements(request: GetSoldRingEntitlementContextRequest) {
    const { orderId, ringItemId } = request;
    const id = orderId ?? ringItemId;
    if (!id || (orderId !== undefined && ringItemId !== undefined)) {
      throw new BadRequestException('Supply one order or ring identifier');
    }
    this.validateIds(id);
    return this.repository.getSoldRingEntitlements(
      orderId
        ? { orderId: id.toLowerCase() }
        : { ringItemId: id.toLowerCase() },
    );
  }

  async markReady(request: MarkOrderReadyForHandoverRequest) {
    this.validateIds(request.orderId, request.finalConfirmationId);
    const { ready, items } = await this.proofs.getFinalQc(request);
    if (
      !ready ||
      !items?.length ||
      items.some(({ qcResultId }) => !isUUID(qcResultId))
    ) {
      throw new ConflictException('Final QC must pass for all ring items');
    }
    const status = await this.repository.markReady(
      request.orderId,
      request.finalConfirmationId,
      items,
    );
    return { orderId: request.orderId, status };
  }

  async complete(request: CompleteOrderAfterHandoverRequest) {
    this.validateIds(request.orderId, request.ringItemId, request.handoverId);
    const proof = await this.proofs.getHandover(request);
    const completedAt = new Date(proof.completedAt ?? '');
    if (
      !proof.completed ||
      proof.orderId !== request.orderId ||
      proof.handoverId !== request.handoverId ||
      proof.handoverType !== 'SALE_PICKUP' ||
      !Number.isFinite(completedAt.getTime()) ||
      !proof.finalConfirmationId ||
      !proof.items?.length
    ) {
      throw new ConflictException('Full order pickup proof is required');
    }
    const status = await this.repository.complete(
      request.orderId,
      proof.finalConfirmationId,
      proof.items,
      completedAt,
    );
    return { orderId: request.orderId, status };
  }

  private validateIds(...ids: string[]): void {
    if (ids.some((id) => !isUUID(id)))
      throw new BadRequestException('Invalid order or proof id');
  }
}
