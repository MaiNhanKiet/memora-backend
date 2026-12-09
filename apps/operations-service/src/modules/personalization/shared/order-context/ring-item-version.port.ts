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
  | 'REQUEST_CHANGES'
  | 'START_REVIEW';

export interface VersionTransitionInput {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly transition: VersionTransition;
}

export interface CreateVersionFromCurrentInput {
  readonly ringItemId: string;
  /** Must still be the current version in Commerce. */
  readonly baseVersionId: string;
  readonly changeReason: string;
  readonly createdByUserId: string;
  /** V1/V2: why the new version exists. Placement after Manager feedback sends MANAGER_REQUESTED. */
  readonly revisionKind?: 'CUSTOMER_EDIT' | 'MANAGER_REQUESTED';
}

/** STALE: the base is no longer the current version, or Commerce refuses it as a base. */
export type CreateVersionFromCurrentResult =
  | { readonly kind: 'CREATED'; readonly versionId: string }
  | { readonly kind: 'STALE' };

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

  /**
   * `OrderingService.CreateRingItemVersionFromCurrent` (PERSO-025): version N+1 from the
   * current one. Idempotent in Commerce: a repeat returns the same new version id.
   * FAILED_PRECONDITION and NOT_FOUND are STALE; anything else throws 503.
   */
  createVersionFromCurrent(
    input: CreateVersionFromCurrentInput,
  ): Promise<CreateVersionFromCurrentResult>;
}

export const RING_ITEM_VERSION_PORT = Symbol('RING_ITEM_VERSION_PORT');
