import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  RingItemReviewTransition,
  type ApplyRingItemReviewTransitionRequest,
  type ApplyRingItemReviewTransitionResponse,
} from '@app/contracts';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
  type RingItemReviewTransitionInput,
} from './ordering.repository';

const REVIEW_TRANSITIONS = {
  [RingItemReviewTransition.MARK_READY_FOR_REVIEW]: {
    from: ['DRAFT'],
    to: 'READY_FOR_REVIEW',
  },
  [RingItemReviewTransition.SUBMIT_FOR_REVIEW]: {
    from: ['READY_FOR_REVIEW'],
    to: 'SUBMITTED',
  },
  [RingItemReviewTransition.START_REVIEW]: {
    from: ['SUBMITTED'],
    to: 'IN_REVIEW',
  },
  [RingItemReviewTransition.APPROVE_REVIEW]: {
    from: ['SUBMITTED', 'IN_REVIEW'],
    to: 'MANAGER_APPROVED',
  },
  [RingItemReviewTransition.RETURN_TO_DRAFT]: {
    from: ['READY_FOR_REVIEW', 'CHANGES_REQUESTED'],
    to: 'DRAFT',
  },
  [RingItemReviewTransition.REQUEST_CHANGES]: {
    from: ['SUBMITTED', 'IN_REVIEW'],
    to: 'CHANGES_REQUESTED',
  },
} as const satisfies Record<
  Exclude<RingItemReviewTransition, RingItemReviewTransition.UNSPECIFIED>,
  Pick<RingItemReviewTransitionInput, 'from' | 'to'>
>;

@Injectable()
export class ApplyRingItemReviewTransitionUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
  ) {}

  async execute(
    request: ApplyRingItemReviewTransitionRequest,
  ): Promise<ApplyRingItemReviewTransitionResponse> {
    const { orderId, ringItemId, ringItemVersionId, transition } = request;
    if (!isUUID(orderId) || !isUUID(ringItemId) || !isUUID(ringItemVersionId)) {
      throw new BadRequestException(
        'Order, ring item and version IDs must be UUIDs',
      );
    }
    if (
      transition === RingItemReviewTransition.UNSPECIFIED ||
      !(transition in REVIEW_TRANSITIONS)
    ) {
      throw new BadRequestException('Invalid ring item review transition');
    }

    // The repository records the Manager decision notice (DESIGN_APPROVED /
    // DESIGN_CHANGES_REQUESTED) in the outbox within the transition's transaction.
    const result = await this.repository.applyRingItemReviewTransition({
      orderId: orderId.toLowerCase(),
      ringItemId: ringItemId.toLowerCase(),
      ringItemVersionId: ringItemVersionId.toLowerCase(),
      ...REVIEW_TRANSITIONS[transition],
    });
    return {
      ringItemVersionId: result.ringItemVersionId,
      status: result.status,
    };
  }
}
