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

export interface VersionTransitionInput {
  readonly ringItemVersionId: string;
  readonly toStatus: string;
  readonly expectedFromStatus: string;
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
   * `OrderingService.TransitionRingItemVersionStatus`. FAILED_PRECONDITION / ABORTED /
   * NOT_FOUND throw 409 VERSION_STATUS_CONFLICT. Returns the status Commerce reports.
   */
  transition(
    input: VersionTransitionInput,
  ): Promise<{ readonly status: string }>;
}

export const RING_ITEM_VERSION_PORT = Symbol('RING_ITEM_VERSION_PORT');
