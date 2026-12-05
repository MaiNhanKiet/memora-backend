import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  GetFullOrderHandoverForRingItemRequest,
  GetFullOrderHandoverForRingItemResponse,
} from '@app/contracts';
import {
  HANDOVER_PROOF_REPOSITORY,
  type HandoverProofRepository,
} from './handover-proof.repository';

@Injectable()
export class GetFullOrderHandoverUseCase {
  constructor(
    @Inject(HANDOVER_PROOF_REPOSITORY)
    private readonly repository: HandoverProofRepository,
  ) {}

  /** Any verified full-order handover proof (store pickup today; delivery plugs in later). */
  executeFullOrderProofForOrder(orderId: string) {
    if (!isUUID(orderId)) {
      throw new BadRequestException('orderId must be a UUID');
    }
    return this.repository.findFullOrderProofByOrder(orderId.toLowerCase());
  }

  async execute(
    request: GetFullOrderHandoverForRingItemRequest,
  ): Promise<GetFullOrderHandoverForRingItemResponse> {
    const ringItemId = request.ringItemId;
    if (!isUUID(ringItemId)) {
      throw new BadRequestException('ringItemId must be a UUID');
    }

    if (request.handoverId !== undefined) {
      if (!isUUID(request.handoverId))
        throw new BadRequestException('handoverId must be a UUID');
      return this.repository.findPickupProof(
        ringItemId.toLowerCase(),
        request.handoverId.toLowerCase(),
      );
    }

    const orderId = await this.repository.findCompletedOrderIdByRingItemId(
      ringItemId.toLowerCase(),
    );
    return orderId ? { completed: true, orderId } : { completed: false };
  }
}
