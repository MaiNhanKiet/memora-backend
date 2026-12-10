import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  BeginHandoverRecoveryRequest,
  CompleteOrderAfterHandoverRequest,
  GetOrderFinalQcProofRequest,
  GetFullOrderHandoverForRingItemResponse,
  GetOrderFinalQcProofResponse,
  GetPickupOrderContextRequest,
  GetSoldRingEntitlementContextRequest,
  MarkOrderReadyForHandoverRequest,
  DeliveryPickupFallbackRequest,
  DeliveryPickupFallbackReason,
  SwitchReturnedDeliveryToPickupRequest,
  GetOrderNumbersRequest,
} from '@app/contracts';
import { DELIVERY_PICKUP_FALLBACK_REASONS } from '@app/contracts';
import {
  ORDER_HANDOVER_REPOSITORY,
  type OrderHandoverRepository,
} from './order-handover.repository';

export const OPERATIONS_ORDER_PROOFS = Symbol('OPERATIONS_ORDER_PROOFS');

export interface OperationsOrderProofs {
  checkDeliveryPickupFallback(
    request: DeliveryPickupFallbackRequest,
  ): Promise<{ ready: boolean }>;
  getFinalQc(
    request: GetOrderFinalQcProofRequest,
  ): Promise<GetOrderFinalQcProofResponse>;
  getHandover(
    request: CompleteOrderAfterHandoverRequest,
  ): Promise<GetFullOrderHandoverForRingItemResponse>;
}

const ORDER_NUMBERS_MAX = 200;

@Injectable()
export class OrderHandoverUseCases {
  constructor(
    @Inject(ORDER_HANDOVER_REPOSITORY)
    private readonly repository: OrderHandoverRepository,
    @Inject(OPERATIONS_ORDER_PROOFS)
    private readonly proofs: OperationsOrderProofs,
  ) {}

  async switchReturnedDeliveryToPickup(
    request: SwitchReturnedDeliveryToPickupRequest,
  ) {
    this.validateIds(request.orderId, request.deliveryId);
    const reason = this.fallbackReason(request.reason);
    const proof = await this.proofs.checkDeliveryPickupFallback(request);
    if (!proof.ready)
      throw new ConflictException(
        'Two failed deliveries must be returned before scheduling pickup',
      );
    const status = await this.repository.switchDeliveryToPickup(
      request.orderId,
      reason,
    );
    return { orderId: request.orderId, status };
  }

  /** B1: a missing reason (older Operations) is the B10 failed-attempt limit. */
  private fallbackReason(
    reason: string | undefined,
  ): DeliveryPickupFallbackReason {
    if (!reason) return 'DELIVERY_ATTEMPTS_EXHAUSTED';
    const known = DELIVERY_PICKUP_FALLBACK_REASONS.find(
      (value) => value === reason,
    );
    if (!known) throw new BadRequestException('Invalid pickup fallback reason');
    return known;
  }

  getContext({ orderId }: GetPickupOrderContextRequest) {
    this.validateIds(orderId);
    return this.repository.getContext(orderId);
  }

  /** D-GAP-02, internal: business order numbers for the shipper reads (at most 200 ids). */
  async getOrderNumbers({ orderIds }: GetOrderNumbersRequest) {
    const ids = [...new Set((orderIds ?? []).map((id) => id.toLowerCase()))];
    if (ids.length > ORDER_NUMBERS_MAX || ids.some((id) => !isUUID(id))) {
      throw new BadRequestException('Invalid order ids');
    }
    if (!ids.length) return { items: [] };
    return { items: await this.repository.getOrderNumbers(ids) };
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

  async beginRecovery(request: BeginHandoverRecoveryRequest) {
    const { orderId, finalConfirmationId, recoveryId } = request;
    this.validateIds(orderId, finalConfirmationId, recoveryId);
    const version = await this.repository.readStatusVersion(orderId);
    const proof = await this.proofs.getFinalQc({
      ...request,
      purpose: 'BEGIN_HANDOVER_RECOVERY',
    });
    if (proof.recoveryId !== recoveryId || !proof.recoveryApproved)
      throw new ConflictException(
        'The current handover recovery has not been approved',
      );
    const status = await this.repository.beginRecovery(
      orderId,
      finalConfirmationId,
      version,
    );
    return { orderId, status, recoveryId };
  }

  async markReady(request: MarkOrderReadyForHandoverRequest) {
    this.validateIds(request.orderId, request.finalConfirmationId);
    if (request.recoveryId !== undefined) this.validateIds(request.recoveryId);
    const version = await this.repository.readStatusVersion(request.orderId);
    const { ready, items, recoveryId } = await this.proofs.getFinalQc(request);
    if (
      !ready ||
      recoveryId !== request.recoveryId ||
      !items?.length ||
      items.some(({ qcResultId }) => !isUUID(qcResultId))
    ) {
      throw new ConflictException('Final QC must pass for all ring items');
    }
    const status = await this.repository.markReady(
      request.orderId,
      request.finalConfirmationId,
      items,
      version,
    );
    return { orderId: request.orderId, status, recoveryId };
  }

  async complete(request: CompleteOrderAfterHandoverRequest) {
    this.validateIds(request.orderId, request.ringItemId, request.handoverId);
    const proof = await this.proofs.getHandover(request);
    const completedAt = new Date(proof.completedAt ?? '');
    if (
      !proof.completed ||
      proof.orderId !== request.orderId ||
      proof.handoverId !== request.handoverId ||
      (proof.handoverType !== 'SALE_PICKUP' &&
        proof.handoverType !== 'SALE_DELIVERY') ||
      !Number.isFinite(completedAt.getTime()) ||
      !proof.finalConfirmationId ||
      !proof.items?.length
    ) {
      throw new ConflictException(
        'Verified full order handover proof is required',
      );
    }
    const status = await this.repository.complete(
      request.orderId,
      proof.finalConfirmationId,
      proof.items,
      completedAt,
      proof.handoverType === 'SALE_PICKUP' ? 'PICKUP' : 'DELIVERY',
    );
    return { orderId: request.orderId, status };
  }

  private validateIds(...ids: string[]): void {
    if (ids.some((id) => !isUUID(id)))
      throw new BadRequestException('Invalid order or proof id');
  }
}
