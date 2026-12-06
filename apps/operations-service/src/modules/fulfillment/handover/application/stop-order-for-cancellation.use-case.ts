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
  snapshot(orderId: string): Promise<CancellationProductionSnapshot>;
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

  snapshot(orderId: string) {
    if (!isUUID(orderId)) throw new BadRequestException('Invalid order ID');
    return this.control.snapshot(orderId.toLowerCase());
  }

  stop(request: StopOrderForCancellationRequest) {
    if (
      ![request.orderId, request.requestId, request.finalConfirmationId].every(
        (id) => isUUID(id),
      )
    )
      throw new BadRequestException('Invalid order cancellation reference');
    return this.control.stop(request);
  }
}
