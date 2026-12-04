/**
 * Ring Item Version facts and lifecycle calls that placement needs from Commerce (D-P-20).
 * No Nest, Prisma or gRPC types here. Commerce unavailable throws 503 COMMERCE_UNAVAILABLE
 * so callers fail closed.
 */
import type { VerifiedActor } from '@app/contracts';

export interface RingItemVersionRef {
  readonly id: string;
  readonly status: string;
  /** Empty string when Commerce did not send one. */
  readonly templateVariantId: string;
}

/** Review transitions, customer and Manager (Commerce RingItemReviewService). */
export type VersionTransition =
  | 'MARK_READY_FOR_REVIEW'
  | 'SUBMIT_FOR_REVIEW'
  | 'RETURN_TO_DRAFT'
  | 'APPROVE_REVIEW'
  | 'REQUEST_CHANGES';

export interface VersionTransitionInput {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly transition: VersionTransition;
}

export interface RingItemVersionPort {
  /**
   * `OrderingService.ListRingItemVersions` with the caller's verified actor (Commerce checks
   * ownership). Undefined when Commerce answers NOT_FOUND.
   */
  listVersions(
    actor: VerifiedActor,
    orderId: string,
    ringItemId: string,
  ): Promise<readonly RingItemVersionRef[] | undefined>;

  /**
   * `RingItemReviewService.ApplyRingItemReviewTransition`. A rejected or conflicting
   * transition throws 409 VERSION_STATUS_CONFLICT. Returns the status Commerce reports.
   */
  transition(
    input: VersionTransitionInput,
  ): Promise<{ readonly status: string }>;
}

export const RING_ITEM_VERSION_PORT = Symbol('RING_ITEM_VERSION_PORT');
