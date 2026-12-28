import { Inject, Injectable } from '@nestjs/common';
import type {
  GetPlacementRequest,
  PlacementView,
  SavePlacementRequest,
  ValidatePlacementRequest,
  ValidatePlacementResponse,
} from '@app/contracts';
import { ArCheckService } from './ar-check.service';
import { PlacementReason, placementErrors } from './placement.errors';
import {
  RingWavecodeService,
  planRingRender,
  ringArtworkChecksumOf,
  ringWavecodePrefix,
  type RenderedRingWavecode,
} from './ring-wavecode.service';
import { PlacementPreviewService } from './placement-preview.service';
import {
  PlacementSupport,
  requireId,
  type ItemContext,
  type SourceContext,
} from './placement-support';
import {
  PLACEMENT_REPOSITORY,
  type PlacementRepository,
} from './placement.repository';

const CUSTOMER_REVISION_REASON = 'Customer revision after manager review';

/** PERSO-015. Read only; works in every version status (`editable` tells the client). */
@Injectable()
export class GetPlacementUseCase {
  constructor(
    private readonly support: PlacementSupport,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly repository: PlacementRepository,
    private readonly previews: PlacementPreviewService,
  ) {}

  async execute(request: GetPlacementRequest): Promise<PlacementView> {
    const item = await this.support.resolveItem(request);
    const source = await this.support.resolveSource(item);
    const context = await this.support.resolveSpec(item, source);
    const stored = await this.repository.findPlacement(item.versionId);
    return this.previews.attach(
      this.support.toView(item, source, context, stored, item.versionStatus),
      item,
      stored,
    );
  }
}

/** PERSO-017. Dry run: nothing is stored and Commerce is only read. */
@Injectable()
export class ValidatePlacementUseCase {
  constructor(private readonly support: PlacementSupport) {}

  async execute(
    request: ValidatePlacementRequest,
  ): Promise<ValidatePlacementResponse> {
    const item = await this.support.resolveItem(request);
    this.support.requireEditable(item);
    const source = await this.support.resolveSource(item);
    const context = await this.support.resolveSpec(item, source);
    const { violations, placement } = this.support.evaluate(
      item,
      source,
      context,
      request.placement,
    );
    if (placement === undefined || violations.length > 0) {
      return { valid: false, violations: [...violations] };
    }
    return {
      valid: true,
      violations: [],
      placementHash: this.support.hashOf(item, source, context, placement),
    };
  }
}

/**
 * PERSO-016. Upsert of the single placement of the current version while it is editable.
 * - DRAFT: saved in place.
 * - READY_FOR_REVIEW: first goes back to DRAFT through Commerce (the earlier customer approval no
 *   longer matches the new placement).
 * - CHANGES_REQUESTED (MF02-AF01): the version stays as history; Commerce creates version N+1
 *   (DRAFT, current) and the placement is saved on it. Approvals and Manager reviews stay with
 *   the old version. `personalization_placements` holds one row per version, so the edited
 *   placement is the only Operations row the new version needs; source bindings and consents
 *   are keyed by ring item and carry over untouched.
 * SOUNDWAVE: segment, wave style and artwork are per ring. The source's segment and style are
 * only the defaults; a ring that asks for another (segment, style) gets its own wavecode
 * rendered by the worker under a ring-scoped key (the source-level style lock does not apply),
 * otherwise it reuses the source's vector.
 * `expectedVersionId` (optional) must equal the current version, else 409 VERSION_NOT_CURRENT.
 */
@Injectable()
export class SavePlacementUseCase {
  constructor(
    private readonly support: PlacementSupport,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly repository: PlacementRepository,
    private readonly ringWavecode: RingWavecodeService,
    private readonly previews: PlacementPreviewService,
    private readonly arChecks: ArCheckService,
  ) {}

  async execute(request: SavePlacementRequest): Promise<PlacementView> {
    const current = await this.support.resolveItem(request);
    if (
      request.expectedVersionId !== undefined &&
      request.expectedVersionId !== ''
    ) {
      const expected = requireId(
        request.expectedVersionId,
        PlacementReason.INVALID_VERSION_ID,
      );
      if (expected !== current.versionId) {
        throw placementErrors.conflict(PlacementReason.VERSION_NOT_CURRENT);
      }
    }
    this.support.requireEditable(current);
    await this.support.requireConsentAccepted(current);
    const item = current;
    const source = await this.support.resolveSource(item);
    const context = await this.support.resolveSpec(item, source);
    const { violations, placement } = this.support.evaluate(
      item,
      source,
      context,
      request.placement,
    );
    if (placement === undefined || violations.length > 0) {
      throw placementErrors.invalidPlacement(violations);
    }

    let target: ItemContext = item;
    if (item.versionStatus === 'CHANGES_REQUESTED') {
      const created = await this.support.versions.createVersionFromCurrent({
        ringItemId: item.ringItemId,
        baseVersionId: item.versionId,
        changeReason: CUSTOMER_REVISION_REASON,
        createdByUserId: '',
        revisionKind: 'MANAGER_REQUESTED',
      });
      if (created.kind === 'STALE') {
        throw placementErrors.conflict(PlacementReason.VERSION_NOT_CURRENT);
      }
      target = {
        ...item,
        versionId: created.versionId.toLowerCase(),
        versionStatus: 'DRAFT',
      };
    }

    // The ring's own wavecode is rendered under the (possibly new) version id, before the
    // READY_FOR_REVIEW -> DRAFT transition so a worker failure changes nothing in Commerce.
    const { ownArtwork, ...stored } = placement;
    // A "Try" with the segment and style already stored for this version reuses that render;
    // any other one counts toward the per-version limit (decision 10/12/2026).
    const previous = ownArtwork
      ? await this.repository.findPlacement(target.versionId)
      : undefined;
    const plan = ownArtwork
      ? planRingRender(
          previous,
          stored,
          ringWavecodePrefix(target.orderId, target.versionId),
        )
      : undefined;
    if (plan === 'LIMIT') {
      throw placementErrors.conflict(
        PlacementReason.RING_WAVECODE_RENDER_LIMIT_REACHED,
      );
    }
    const reused = plan === 'REUSE' ? previous : undefined;
    const rendered: RenderedRingWavecode | undefined = !ownArtwork
      ? undefined
      : reused !== undefined
        ? {
            key: reused.vectorAssetKey,
            checksum: ringArtworkChecksumOf(reused.vectorAssetKey),
          }
        : await this.renderRingWavecode(target, source, stored);
    const vectorAssetKey = rendered?.key ?? source.vector.key;

    // Re-read the version after waiting for the same lock as submit-for-review.
    const { saved, finalStatus } = await this.repository.withVersionLock(
      target.versionId,
      async () => {
        const latest = await this.support.resolveItem(request);
        if (latest.versionId !== target.versionId) {
          throw placementErrors.conflict(PlacementReason.VERSION_NOT_CURRENT);
        }
        this.support.requireEditable(latest);
        if (latest.versionStatus !== target.versionStatus) {
          throw placementErrors.conflict(PlacementReason.VERSION_NOT_EDITABLE);
        }
        let current = latest.versionStatus;
        if (current !== 'DRAFT') {
          const moved = await this.support.versions.transition({
            orderId: item.orderId,
            ringItemId: item.ringItemId,
            ringItemVersionId: target.versionId,
            transition: 'RETURN_TO_DRAFT',
          });
          current = moved.status;
        }
        const row = await this.repository.savePlacement({
          ringItemVersionId: target.versionId,
          sourceId: source.sourceId,
          ...stored,
          vectorAssetKey,
          mappingVersion: context.spec.mappingVersion,
          constraintsHash: context.spec.constraintsHash,
          placementHash: this.support.hashOf(
            target,
            source,
            context,
            placement,
            rendered?.checksum,
          ),
          customerIdentityId: item.customerIdentityId,
          countsRingRender: rendered !== undefined && reused === undefined,
        });
        return { saved: row, finalStatus: current };
      },
    );
    // A2: measured after the save committed and outside the version lock. It never throws, so
    // a slow or broken worker only leaves the result PENDING.
    const fresh = await this.arChecks.check({
      orderId: target.orderId,
      ringItemId: target.ringItemId,
      ringItemVersionId: target.versionId,
      sourceId: source.sourceId,
      placementHash: saved.placementHash,
      sizeMm: [saved.widthMm, saved.heightMm],
      artwork:
        reused !== undefined
          ? this.arChecks.artworkOfStored(target, source, reused)
          : this.arChecks.artworkAfterSave(target, source, rendered),
    });
    if (target.package === 'SOUNDWAVE') {
      // Earlier "Try" renders of this version are no longer referenced (the client deletes none).
      await this.ringWavecode.removeSupersededRenders(
        target.orderId,
        target.versionId,
        rendered?.key,
      );
    }
    const row = this.arChecks.isEnabled()
      ? await this.arChecks.reload(target.versionId, saved)
      : saved;
    return this.previews.attach(
      this.support.toView(target, source, context, row, finalStatus, fresh),
      target,
      row,
    );
  }

  private renderRingWavecode(
    target: ItemContext,
    source: SourceContext,
    placement: { segmentStartMs?: number; waveStyle?: string },
  ): Promise<RenderedRingWavecode> {
    const facts = source.soundwave;
    if (
      facts?.rawAssetKey === undefined ||
      facts.contentType === undefined ||
      facts.declaredDurationMs === undefined ||
      placement.segmentStartMs === undefined ||
      placement.waveStyle === undefined
    ) {
      throw placementErrors.conflict(PlacementReason.SOURCE_NOT_READY);
    }
    return this.ringWavecode.render({
      sourceId: source.sourceId,
      orderId: target.orderId,
      ringItemId: target.ringItemId,
      ringItemVersionId: target.versionId,
      rawAssetKey: facts.rawAssetKey,
      contentType: facts.contentType,
      declaredDurationMs: facts.declaredDurationMs,
      segmentStartMs: placement.segmentStartMs,
      style: placement.waveStyle,
    });
  }
}
