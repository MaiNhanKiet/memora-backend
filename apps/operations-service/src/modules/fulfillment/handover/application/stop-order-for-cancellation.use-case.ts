import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  CancellationProductionSnapshot,
  StopOrderForCancellationRequest,
} from '@app/contracts';

export const PICKUP_CANCELLATION_CONTROL = Symbol(
  'PICKUP_CANCELLATION_CONTROL',
);

export interface PickupCancellationControl {
  /** `allowPreLock` (C2): answer the pre-lock snapshot when the order has no Production Lock. */
  snapshot(
    orderId: string,
    allowPreLock: boolean,
  ): Promise<CancellationProductionSnapshot>;
  stop(
    request: StopOrderForCancellationRequest,
  ): Promise<CancellationProductionSnapshot>;
}

@Injectable()
export class StopOrderForCancellationUseCase {
  constructor(
    @Inject(PICKUP_CANCELLATION_CONTROL)
    private readonly control: PickupCancellationControl,
  ) {}

  snapshot(orderId: string, allowPreLock = false) {
    if (!isUUID(orderId)) throw new BadRequestException('Invalid order ID');
    return this.control.snapshot(orderId.toLowerCase(), allowPreLock);
  }

  stop(request: StopOrderForCancellationRequest) {
    const preLock = request.preLock === true;
    // C2: a pre-lock stop has no Final Confirmation to prove.
    const references = preLock
      ? [request.orderId, request.requestId]
      : [request.orderId, request.requestId, request.finalConfirmationId];
    if (
      !references.every((id) => isUUID(id)) ||
      (preLock && Boolean(request.finalConfirmationId))
    )
      throw new BadRequestException('Invalid order cancellation reference');
    return this.control.stop({
      ...request,
      finalConfirmationId: request.finalConfirmationId ?? '',
      preLock,
    });
  }
}
