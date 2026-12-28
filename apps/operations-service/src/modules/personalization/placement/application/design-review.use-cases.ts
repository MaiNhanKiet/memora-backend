import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  parseVerifiedActor,
  requireUserActor,
  type VerifiedActorWire,
} from '@app/common';
import {
  DESIGN_REVIEW_DECISIONS,
  type DecideDesignReviewRequest,
  type DesignReviewDecision,
  type DesignReviewDetail,
  type DesignReviewPreview,
  type DesignReviewSummary,
  type DesignTransitionResponse,
  type GetDesignReviewRequest,
  type ListDesignReviewsRequest,
  type ListDesignReviewsResponse,
  type ArFrameMatch,
  type ScanDesignReviewArRequest,
  type StartDesignReviewRequest,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/object-storage/object-storage.port';
import {
  ORDER_PERSONALIZATION_CONTEXT_PORT,
  type OrderPersonalizationContext,
  type OrderPersonalizationContextPort,
  type RingItemPersonalizationContext,
} from '../../shared/order-context/order-personalization-context.port';
import {
  RING_ITEM_VERSION_PORT,
  type RingItemVersionPort,
} from '../../shared/order-context/ring-item-version.port';
import { placementErrors, PlacementReason } from './placement.errors';
import {
  PLACEMENT_REPOSITORY,
  type ApprovalReviewRecord,
  type PlacementRecord,
  type PlacementRepository,
} from './placement.repository';
import { arOf } from './ar-check.rules';
import {
  PlacementSupport,
  requireId,
  storedOf,
  type ItemContext,
} from './placement-support';
import { ArCheckService } from './ar-check.service';
import { ArFrameScanService } from '../../shared/source-processing/application/ar-frame-scan.service';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_NOTES = 1000;
/** Orders fetched from Commerce at the same time while building the queue. */
const ORDER_FETCH_BATCH = 10;

export const PREVIEW_SECONDS = 300;
const SUBMITTED = 'SUBMITTED';
const IN_REVIEW = 'IN_REVIEW';
/** Versions the Manager can act on: waiting in the queue or already opened. */
const REVIEWABLE_STATUSES: ReadonlySet<string> = new Set([
  SUBMITTED,
  IN_REVIEW,
]);
const TARGET_STATUS: Record<DesignReviewDecision, string> = {
  APPROVE: 'MANAGER_APPROVED',
  REQUEST_CHANGES: 'CHANGES_REQUESTED',
};

/** A review located in Commerce: the order and ring item whose current version is the review's. */
interface LocatedReview {
  readonly review: ApprovalReviewRecord;
  readonly order: OrderPersonalizationContext;
  readonly item: RingItemPersonalizationContext;
  readonly package: 'FINGERPRINT' | 'SOUNDWAVE';
  readonly sourceId: string;
  readonly placement: PlacementRecord;
}

/** Shared steps of PERSO-020..022. The system has one Store, so nothing is filtered by Store. */
@Injectable()
export class DesignReviewSupport {
  constructor(
    @Inject(PLACEMENT_REPOSITORY)
    readonly repository: PlacementRepository,
    @Inject(ORDER_PERSONALIZATION_CONTEXT_PORT)
    private readonly orders: OrderPersonalizationContextPort,
  ) {}

  /** The caller must be a signed-in user; the Gateway already checked DESIGN_REVIEW. */
  requireUserId(actor: VerifiedActorWire | undefined): string {
    return requireUserActor(parseVerifiedActor(actor)).userId;
  }

  /**
   * Finds the order and ring item that currently hold `review`'s version, or undefined when
   * the order is unknown or the version is no longer current (or not FP/SW).
   */
  async locate(
    review: ApprovalReviewRecord,
    orderCache: Map<string, Promise<OrderPersonalizationContext | undefined>>,
  ): Promise<LocatedReview | undefined> {
    const placement = await this.repository.findPlacement(
      review.ringItemVersionId,
    );
    if (placement === undefined) {
      return undefined;
    }
    const orderIds = await this.repository.findOrderIdsOfSource(
      placement.sourceId,
    );
    for (const orderId of orderIds) {
      const order = await this.fetchOrder(orderId, orderCache);
      const item = order?.ringItems.find(
        (candidate) =>
          candidate.currentVersionId?.toLowerCase() ===
          review.ringItemVersionId,
      );
      if (
        order !== undefined &&
        item !== undefined &&
        (item.personalizationPackage === 'FINGERPRINT' ||
          item.personalizationPackage === 'SOUNDWAVE')
      ) {
        return {
          review,
          order,
          item,
          package: item.personalizationPackage,
          sourceId: placement.sourceId,
          placement,
        };
      }
    }
    return undefined;
  }

  fetchOrder(
    orderId: string,
    cache: Map<string, Promise<OrderPersonalizationContext | undefined>>,
  ): Promise<OrderPersonalizationContext | undefined> {
    let pending = cache.get(orderId);
    if (pending === undefined) {
      pending = this.orders.getOrderPersonalizationContext(orderId);
      cache.set(orderId, pending);
    }
    return pending;
  }

  /** The review row, only when it is the latest approval of its version. */
  async requireReview(reviewId: unknown): Promise<ApprovalReviewRecord> {
    const id = requireId(reviewId, PlacementReason.INVALID_REVIEW_ID);
    const review = await this.repository.findApprovalReview(id);
    if (review === undefined || !review.isLatest) {
      throw placementErrors.notFound(PlacementReason.REVIEW_NOT_FOUND);
    }
    return {
      ...review,
      ringItemVersionId: review.ringItemVersionId.toLowerCase(),
    };
  }
}

function toSummary(located: LocatedReview): DesignReviewSummary {
  return {
    reviewId: located.review.reviewId,
    orderId: located.order.orderId,
    ringItemId: located.item.ringItemId,
    ringItemVersionId: located.review.ringItemVersionId,
    personalizationPackage: located.package,
    submittedAt: located.review.approvedAt.toISOString(),
    versionStatus: located.item.versionStatus,
    ...(located.item.versionNo === undefined
      ? {}
      : { versionNo: located.item.versionNo }),
    ...(located.item.revisionKind === undefined
      ? {}
      : { revisionKind: located.item.revisionKind }),
    ...arOf(located.placement, located.package),
  };
}

/**
 * PERSO-020. Ring item versions that are the current one and SUBMITTED or IN_REVIEW in Commerce, FP/SW
 * only, oldest first. Candidates come from the latest customer approval per version
 * (`reviewId`); Commerce is the authority for the status.
 */
@Injectable()
export class ListDesignReviewsUseCase {
  constructor(private readonly support: DesignReviewSupport) {}

  async execute(
    request: ListDesignReviewsRequest,
  ): Promise<ListDesignReviewsResponse> {
    this.support.requireUserId(request.actor);
    const page = positiveInt(request.page, 1);
    const limit = Math.min(
      positiveInt(request.limit, DEFAULT_LIMIT),
      MAX_LIMIT,
    );
    const orderFilter =
      request.orderId === undefined || request.orderId === ''
        ? undefined
        : requireId(request.orderId, PlacementReason.INVALID_ORDER_ID);

    const candidates = await this.support.repository.listPendingApprovals();
    const cache = new Map<
      string,
      Promise<OrderPersonalizationContext | undefined>
    >();
    const queue: DesignReviewSummary[] = [];
    for (let start = 0; start < candidates.length; start += ORDER_FETCH_BATCH) {
      const located = await Promise.all(
        candidates
          .slice(start, start + ORDER_FETCH_BATCH)
          .map((review) => this.support.locate(review, cache)),
      );
      for (const entry of located) {
        if (
          entry !== undefined &&
          REVIEWABLE_STATUSES.has(entry.item.versionStatus) &&
          (orderFilter === undefined ||
            entry.order.orderId.toLowerCase() === orderFilter)
        ) {
          queue.push(toSummary(entry));
        }
      }
    }
    const offset = (page - 1) * limit;
    return {
      items: queue.slice(offset, offset + limit),
      total: queue.length,
      page,
      limit,
    };
  }
}

/**
 * PERSO-021. Detail of one review for the Manager: ids, statuses and, when the exact version
 * under review has a stored vector asset, a 300 s presigned SVG preview (never the object key).
 */
@Injectable()
export class GetDesignReviewUseCase {
  constructor(
    private readonly support: DesignReviewSupport,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async execute(request: GetDesignReviewRequest): Promise<DesignReviewDetail> {
    this.support.requireUserId(request.actor);
    const review = await this.support.requireReview(request.reviewId);
    const located = await this.support.locate(review, new Map());
    if (located === undefined) {
      throw placementErrors.notFound(PlacementReason.REVIEW_NOT_FOUND);
    }
    const placement = await this.support.repository.findPlacement(
      review.ringItemVersionId,
    );
    const source = await this.support.repository.findActiveBoundSource(
      located.item.ringItemId,
    );
    const summary = toSummary(located);
    const preview =
      placement === undefined || placement.vectorAssetKey === ''
        ? undefined
        : await this.buildPreview(
            placement.vectorAssetKey,
            placement.placementHash === review.placementHash,
          );
    return {
      ...summary,
      versionStatus: located.item.versionStatus,
      ...(placement === undefined
        ? {}
        : { placement: storedOf(placement, located.package) }),
      placementHash: placement?.placementHash ?? '',
      customerApproval: {
        approvedAt: review.approvedAt.toISOString(),
        placementHash: review.placementHash,
      },
      sources:
        source === undefined
          ? []
          : [
              {
                sourceId: source.sourceId,
                sourceType: source.sourceType,
                status: source.status,
              },
            ],
      ...(preview === undefined ? {} : { preview }),
      ...(located.item.template === undefined
        ? {}
        : { template: { ...located.item.template } }),
    };
  }

  /** A missing object or a storage failure omits the preview instead of failing the read. */
  private async buildPreview(
    vectorAssetKey: string,
    matchesCustomerApproval: boolean,
  ): Promise<DesignReviewPreview | undefined> {
    try {
      if (!(await this.storage.objectExists(vectorAssetKey))) {
        return undefined;
      }
      const presigned = await this.storage.presignGet(vectorAssetKey, {
        expiresInSeconds: PREVIEW_SECONDS,
        contentType: 'image/svg+xml',
      });
      return {
        svgUrl: presigned.url,
        expiresInSeconds: PREVIEW_SECONDS,
        matchesCustomerApproval,
      };
    } catch {
      return undefined;
    }
  }
}

/**
 * PERSO-022. The version must still be the current one and SUBMITTED or IN_REVIEW (a SUBMITTED
 * version is started in the same locked step, then decided). APPROVE moves it to
 * MANAGER_APPROVED, REQUEST_CHANGES (notes required) to CHANGES_REQUESTED; a MANAGER_REVIEW
 * row is written first with the verified caller, then Commerce moves the version. A repeat of the same decision on a version that is
 * already in the target status returns that state and writes at most the missing row.
 * Consent is not re-checked: the Manager reviews what the customer already approved.
 */
@Injectable()
export class DecideDesignReviewUseCase {
  constructor(
    private readonly support: DesignReviewSupport,
    @Inject(RING_ITEM_VERSION_PORT)
    private readonly versions: RingItemVersionPort,
  ) {}

  async execute(
    request: DecideDesignReviewRequest,
  ): Promise<DesignTransitionResponse> {
    const userId = this.support.requireUserId(request.actor);
    const decision = parseDecision(request.decision);
    const notes = parseNotes(decision, request.notes);
    const expectedVersionId = requireId(
      request.expectedRingItemVersionId,
      PlacementReason.INVALID_VERSION_ID,
    );
    const review = await this.support.requireReview(request.reviewId);
    if (review.ringItemVersionId !== expectedVersionId) {
      throw placementErrors.conflict(PlacementReason.VERSION_NOT_CURRENT);
    }
    const repository = this.support.repository;
    // Two Managers deciding opposite at once: the version lock serialises read status ->
    // review row -> Commerce transition, and the status is re-read inside the lock so the
    // loser sees the winner's status and writes no row.
    return repository.withVersionLock(review.ringItemVersionId, async () => {
      const located = await this.support.locate(review, new Map());
      if (located === undefined) {
        throw placementErrors.conflict(PlacementReason.VERSION_NOT_CURRENT);
      }
      const target = TARGET_STATUS[decision];
      const record = {
        ringItemVersionId: review.ringItemVersionId,
        actorUserId: userId,
        decision,
        notes,
        placementHash: review.placementHash,
      } as const;

      if (located.item.versionStatus === target) {
        if (
          (await repository.findLatestManagerDecision(
            review.ringItemVersionId,
          )) !== decision
        ) {
          await repository.recordManagerReview(record);
        }
        return result(located, target);
      }
      if (!REVIEWABLE_STATUSES.has(located.item.versionStatus)) {
        throw placementErrors.conflict(PlacementReason.VERSION_STATUS_CONFLICT);
      }

      // The review row is written BEFORE Commerce moves the version, so Commerce never changes
      // status without a record. If the transition then fails, the row stays and the version is
      // still SUBMITTED: the same decision retried skips the row (latest decision matches) and
      // runs the transition again; a different decision writes its own newer row.
      if (
        (await repository.findLatestManagerDecision(
          review.ringItemVersionId,
        )) !== decision
      ) {
        await repository.recordManagerReview(record);
      }
      if (located.item.versionStatus === SUBMITTED) {
        await this.versions.transition({
          orderId: located.order.orderId,
          ringItemId: located.item.ringItemId,
          ringItemVersionId: review.ringItemVersionId,
          transition: 'START_REVIEW',
        });
      }
      const moved = await this.versions.transition({
        orderId: located.order.orderId,
        ringItemId: located.item.ringItemId,
        ringItemVersionId: review.ringItemVersionId,
        transition:
          decision === 'APPROVE' ? 'APPROVE_REVIEW' : 'REQUEST_CHANGES',
      });
      return result(located, moved.status);
    });
  }
}

/**
 * SUBMITTED -> IN_REVIEW (D2). Same locate and lock as the decision. A repeat on an IN_REVIEW
 * version returns that state without calling Commerce.
 */
@Injectable()
export class StartDesignReviewUseCase {
  constructor(
    private readonly support: DesignReviewSupport,
    @Inject(RING_ITEM_VERSION_PORT)
    private readonly versions: RingItemVersionPort,
  ) {}

  async execute(
    request: StartDesignReviewRequest,
  ): Promise<DesignTransitionResponse> {
    this.support.requireUserId(request.actor);
    const expectedVersionId = requireId(
      request.expectedRingItemVersionId,
      PlacementReason.INVALID_VERSION_ID,
    );
    const review = await this.support.requireReview(request.reviewId);
    if (review.ringItemVersionId !== expectedVersionId) {
      throw placementErrors.conflict(PlacementReason.VERSION_NOT_CURRENT);
    }
    return this.support.repository.withVersionLock(
      review.ringItemVersionId,
      async () => {
        const located = await this.support.locate(review, new Map());
        if (located === undefined) {
          throw placementErrors.conflict(PlacementReason.VERSION_NOT_CURRENT);
        }
        if (located.item.versionStatus === IN_REVIEW) {
          return result(located, IN_REVIEW);
        }
        if (located.item.versionStatus !== SUBMITTED) {
          throw placementErrors.conflict(
            PlacementReason.VERSION_STATUS_CONFLICT,
          );
        }
        const moved = await this.versions.transition({
          orderId: located.order.orderId,
          ringItemId: located.item.ringItemId,
          ringItemVersionId: review.ringItemVersionId,
          transition: 'START_REVIEW',
        });
        return result(located, moved.status);
      },
    );
  }
}

function result(
  located: LocatedReview,
  status: string,
): DesignTransitionResponse {
  return {
    ringItemId: located.item.ringItemId,
    ringItemVersionId: located.review.ringItemVersionId,
    status,
  };
}

function parseDecision(value: unknown): DesignReviewDecision {
  const decision = DESIGN_REVIEW_DECISIONS.find((known) => known === value);
  if (decision === undefined) {
    throw placementErrors.invalid(PlacementReason.INVALID_DECISION);
  }
  return decision;
}

function parseNotes(
  decision: DesignReviewDecision,
  value: unknown,
): string | undefined {
  if (value !== undefined && typeof value !== 'string') {
    throw placementErrors.invalid(PlacementReason.INVALID_NOTES);
  }
  const notes = value?.trim() ?? '';
  if (notes.length > MAX_NOTES) {
    throw placementErrors.invalid(PlacementReason.INVALID_NOTES);
  }
  if (decision === 'REQUEST_CHANGES' && notes.length === 0) {
    throw placementErrors.invalid(PlacementReason.NOTES_REQUIRED);
  }
  return notes.length === 0 ? undefined : notes;
}

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
    ? value
    : fallback;
}

/**
 * Manager AR check (2026-12-11, Kiệt): measures the placement under review again when its AR
 * result is missing, PENDING or stale (same rule as the customer's submit, A2), then returns the
 * review detail. A fresh result is kept as it is (no second worker run). Only for a version the
 * Manager can act on. The worker writes under the order's own prefix: an artwork stored
 * elsewhere stays PENDING. The decision rules do not change (YEU / KHONG_QUET_DUOC still warn).
 */
@Injectable()
export class CheckDesignReviewArUseCase {
  constructor(
    private readonly support: DesignReviewSupport,
    private readonly placements: PlacementSupport,
    private readonly arChecks: ArCheckService,
    private readonly detail: GetDesignReviewUseCase,
  ) {}

  async execute(request: GetDesignReviewRequest): Promise<DesignReviewDetail> {
    this.support.requireUserId(request.actor);
    if (!this.arChecks.isEnabled()) {
      throw new ServiceUnavailableException('AR_CHECK_DISABLED');
    }
    const { item, placement } = await reviewableItem(this.support, request);
    const source = await this.placements.resolveSource(item);
    await this.arChecks.recheckIfNeeded(item, source, placement);
    return this.detail.execute({
      actor: request.actor,
      reviewId: request.reviewId,
    });
  }
}

/** The review's ring as the owner sees it, only while the Manager can still act on it. */
async function reviewableItem(
  support: DesignReviewSupport,
  request: GetDesignReviewRequest,
): Promise<{ item: ItemContext; placement: PlacementRecord }> {
  const review = await support.requireReview(request.reviewId);
  const located = await support.locate(review, new Map());
  if (located === undefined) {
    throw placementErrors.notFound(PlacementReason.REVIEW_NOT_FOUND);
  }
  if (!REVIEWABLE_STATUSES.has(located.item.versionStatus)) {
    throw placementErrors.conflict(PlacementReason.VERSION_STATUS_CONFLICT);
  }
  // The customer's ring and source: the Manager acts on the owner's design, read-only here.
  return {
    item: {
      customerIdentityId: located.order.ownerCustomerIdentityId,
      actor: request.actor,
      orderId: located.order.orderId,
      ringItemId: located.item.ringItemId,
      versionId: review.ringItemVersionId,
      versionStatus: located.item.versionStatus,
      package: located.package,
    },
    placement: located.placement,
  };
}

/**
 * AR scan test (2026-12-11, Kiệt): staff photograph a sample engraving before production and see
 * whether the scanner recognises the artwork of the placement under review (the same artwork the
 * AR check measures). Read-only; the frame is never stored.
 */
@Injectable()
export class ScanDesignReviewArUseCase {
  constructor(
    private readonly support: DesignReviewSupport,
    private readonly placements: PlacementSupport,
    private readonly arChecks: ArCheckService,
    private readonly scanner: ArFrameScanService,
  ) {}

  async execute(request: ScanDesignReviewArRequest): Promise<ArFrameMatch> {
    this.support.requireUserId(request.actor);
    const { item, placement } = await reviewableItem(this.support, request);
    const source = await this.placements.resolveSource(item);
    const artwork = this.arChecks.artworkOfStored(item, source, placement);
    return this.scanner.scan(request.frame, [
      { id: item.ringItemId, key: artwork.key },
    ]);
  }
}
