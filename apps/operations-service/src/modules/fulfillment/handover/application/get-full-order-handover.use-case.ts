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
      return this.repository.findProofForRing(
        ringItemId.toLowerCase(),
        request.handoverId.toLowerCase(),
      );
    }

    const found = await this.repository.findCompletedOrderIdByRingItemId(
      ringItemId.toLowerCase(),
    );
    return found
      ? {
          completed: true,
          orderId: found.orderId,
          completedAt: found.completedAt.toISOString(),
          memoryActivationOutcome: found.memoryActivationOutcome,
        }
      : { completed: false };
  }
}
