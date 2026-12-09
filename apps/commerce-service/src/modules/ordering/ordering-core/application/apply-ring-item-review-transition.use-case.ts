import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  RingItemReviewTransition,
  type ApplyRingItemReviewTransitionRequest,
  type ApplyRingItemReviewTransitionResponse,
} from '@app/contracts';
import {
  CUSTOMER_NOTIFIER,
  type CustomerNotifier,
} from './customer-notifier.port';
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
    @Inject(CUSTOMER_NOTIFIER)
    private readonly notifier: CustomerNotifier,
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

    const normalizedOrderId = orderId.toLowerCase();
    const result = await this.repository.applyRingItemReviewTransition({
      orderId: normalizedOrderId,
      ringItemId: ringItemId.toLowerCase(),
      ringItemVersionId: ringItemVersionId.toLowerCase(),
      ...REVIEW_TRANSITIONS[transition],
    });
    this.notifyDecision(normalizedOrderId, result);
    return {
      ringItemVersionId: result.ringItemVersionId,
      status: result.status,
    };
  }

  /**
   * After the committed Manager decision (Operations design review): approved or changes
   * requested. Event id per version and submission, so a re-submitted version is a new event.
   */
  private notifyDecision(
    orderId: string,
    result: { ringItemVersionId: string; status: string; submittedAt?: Date },
  ): void {
    const type =
      result.status === 'MANAGER_APPROVED'
        ? 'DESIGN_APPROVED'
        : result.status === 'CHANGES_REQUESTED'
          ? 'DESIGN_CHANGES_REQUESTED'
          : undefined;
    if (type === undefined) return;
    const round = result.submittedAt?.getTime() ?? 0;
    void this.notifier.notify({
      type,
      eventId: `${type}:${result.ringItemVersionId}:${round}`,
      subject: { kind: 'ORDER', orderId },
    });
  }
}
