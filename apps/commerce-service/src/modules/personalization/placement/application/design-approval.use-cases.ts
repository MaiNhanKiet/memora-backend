import { Inject, Injectable } from '@nestjs/common';
import type {
  ApproveDesignRequest,
  DesignTransitionResponse,
  SubmitDesignForReviewRequest,
} from '@app/contracts';
import { ArCheckService } from './ar-check.service';
import { placementErrors, PlacementReason } from './placement.errors';
import {
  PLACEMENT_REPOSITORY,
  type PlacementRepository,
} from './placement.repository';
import {
  ringArtworkChecksumOf,
  ringWavecodePrefix,
} from './ring-wavecode.service';
import {
  PlacementSupport,
  requireId,
  type ItemContext,
} from './placement-support';

const HASH = /^[0-9a-f]{64}$/;

function requireCurrentVersion(item: ItemContext, versionId: unknown): void {
  const id = requireId(versionId, PlacementReason.INVALID_VERSION_ID);
  if (id !== item.versionId) {
    throw placementErrors.conflict(PlacementReason.VERSION_NOT_CURRENT);
  }
}

/**
 * PERSO-018. The customer approves exactly the placement they saw: the body hash must equal
 * the stored one, and the placement must sit on the accepted artwork / wavecode style (a
 * SOUNDWAVE ring with its own per-ring wavecode is already final). Writes
 * a CUSTOMER_APPROVAL review (once per version and hash), then Commerce DRAFT ->
 * READY_FOR_REVIEW. An already READY_FOR_REVIEW version with the same approval is a success.
 */
@Injectable()
export class ApproveDesignUseCase {
  constructor(
    private readonly support: PlacementSupport,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly repository: PlacementRepository,
  ) {}

  async execute(
    request: ApproveDesignRequest,
  ): Promise<DesignTransitionResponse> {
    const item = await this.support.resolveItem(request);
    requireCurrentVersion(item, request.ringItemVersionId);
    if (
      typeof request.placementHash !== 'string' ||
      !HASH.test(request.placementHash)
    ) {
      throw placementErrors.invalid(PlacementReason.INVALID_PLACEMENT_HASH);
    }
    const placementHash = request.placementHash;

    const stored = await this.repository.findPlacement(item.versionId);
    if (stored === undefined) {
      throw placementErrors.conflict(PlacementReason.PLACEMENT_NOT_FOUND);
    }
    if (stored.placementHash !== placementHash) {
      throw placementErrors.conflict(PlacementReason.PLACEMENT_CHANGED);
    }

    // Before the idempotent branch: a revoked consent is rejected on a retry too.
    await this.support.requireConsentAccepted(item);
    if (item.versionStatus === 'READY_FOR_REVIEW') {
      const approved = await this.repository.findLatestApprovalHash(
        item.versionId,
      );
      if (approved === placementHash) {
        return transition(item, item.versionStatus);
      }
    }
    if (item.versionStatus !== 'DRAFT') {
      throw placementErrors.conflict(PlacementReason.VERSION_NOT_EDITABLE);
    }

    const source = await this.support.resolveSource(item);
    if (stored.sourceId !== source.sourceId) {
      throw placementErrors.conflict(PlacementReason.ARTWORK_NOT_ACCEPTED);
    }
    // SOUNDWAVE ring with its own wavecode (rendered at PERSO-016 for this exact segment and
    // style): the ring file is final, so the source-level acceptance (PERSO-034) is not needed.
    const ringOwned = stored.vectorAssetKey.startsWith(
      ringWavecodePrefix(item.orderId, item.versionId),
    );
    const accepted = source.acceptedVector;
    const matches = ringOwned
      ? this.support.hashOfRecord(
          stored,
          ringArtworkChecksumOf(stored.vectorAssetKey),
        ) === placementHash
      : accepted !== undefined &&
        stored.vectorAssetKey === accepted.key &&
        this.support.hashOfRecord(stored, accepted.checksum) === placementHash;
    if (!matches) {
      throw placementErrors.conflict(PlacementReason.ARTWORK_NOT_ACCEPTED);
    }

    await this.repository.recordApproval(
      item.versionId,
      item.customerIdentityId,
      placementHash,
    );
    const moved = await this.support.versions.transition({
      orderId: item.orderId,
      ringItemId: item.ringItemId,
      ringItemVersionId: item.versionId,
      transition: 'MARK_READY_FOR_REVIEW',
    });
    return transition(item, moved.status);
  }
}

/**
 * PERSO-019. Needs the version READY_FOR_REVIEW and a customer approval of the placement that
 * is stored now, then Commerce READY_FOR_REVIEW -> SUBMITTED. An already SUBMITTED version is
 * an idempotent success.
 */
@Injectable()
export class SubmitDesignForReviewUseCase {
  constructor(
    private readonly support: PlacementSupport,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly repository: PlacementRepository,
    private readonly arChecks: ArCheckService,
  ) {}

  async execute(
    request: SubmitDesignForReviewRequest,
  ): Promise<DesignTransitionResponse> {
    const item = await this.support.resolveItem(request);
    requireCurrentVersion(item, request.ringItemVersionId);
    if (
      item.versionStatus === 'SUBMITTED' ||
      item.versionStatus === 'IN_REVIEW'
    ) {
      return transition(item, item.versionStatus);
    }
    if (item.versionStatus !== 'READY_FOR_REVIEW') {
      throw placementErrors.conflict(PlacementReason.VERSION_NOT_EDITABLE);
    }
    await this.support.requireConsentAccepted(item);
    await this.recheckAr(item);
    // Hash check and transition run under the version lock that the placement save also
    // takes, so a placement write cannot slip in between them.
    return this.repository.withVersionLock(item.versionId, async () => {
      const stored = await this.repository.findPlacement(item.versionId);
      const expected = request.expectedPlacementHash;
      if (expected !== undefined && expected !== stored?.placementHash) {
        throw placementErrors.conflict(
          `${PlacementReason.PLACEMENT_CHANGED}:${stored?.placementHash ?? 'none'}`,
        );
      }
      const approved = await this.repository.findLatestApprovalHash(
        item.versionId,
      );
      if (
        stored === undefined ||
        approved === undefined ||
        approved !== stored.placementHash
      ) {
        throw placementErrors.conflict(PlacementReason.APPROVAL_REQUIRED);
      }
      const moved = await this.support.versions.transition({
        orderId: item.orderId,
        ringItemId: item.ringItemId,
        ringItemVersionId: item.versionId,
        transition: 'SUBMIT_FOR_REVIEW',
      });
      return transition(item, moved.status);
    });
  }

  /**
   * A2: measures again a ring whose AR result is PENDING or stale before it is submitted.
   * Runs outside the version lock (it can take seconds) and never blocks or fails the submit.
   */
  private async recheckAr(item: ItemContext): Promise<void> {
    if (!this.arChecks.isEnabled()) {
      return;
    }
    try {
      const stored = await this.repository.findPlacement(item.versionId);
      if (stored === undefined) {
        return;
      }
      const source = await this.support.resolveSource(item);
      await this.arChecks.recheckIfNeeded(item, source, stored);
    } catch {
      // The design is submitted either way; the result stays as it was.
    }
  }
}

function transition(
  item: ItemContext,
  status: string,
): DesignTransitionResponse {
  return {
    ringItemId: item.ringItemId,
    ringItemVersionId: item.versionId,
    status,
  };
}
