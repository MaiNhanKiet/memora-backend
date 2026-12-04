import { Inject, Injectable } from '@nestjs/common';
import type {
  GetPlacementRequest,
  PlacementView,
  SavePlacementRequest,
  ValidatePlacementRequest,
  ValidatePlacementResponse,
} from '@app/contracts';
import { placementErrors } from './placement.errors';
import { PlacementSupport } from './placement-support';
import {
  PLACEMENT_REPOSITORY,
  type PlacementRepository,
} from './placement.repository';

/** PERSO-015. Read only; works in every version status (`editable` tells the client). */
@Injectable()
export class GetPlacementUseCase {
  constructor(
    private readonly support: PlacementSupport,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly repository: PlacementRepository,
  ) {}

  async execute(request: GetPlacementRequest): Promise<PlacementView> {
    const item = await this.support.resolveItem(request);
    const source = await this.support.resolveSource(item);
    const context = await this.support.resolveSpec(item, source);
    const stored = await this.repository.findPlacement(item.versionId);
    return this.support.toView(
      item,
      source,
      context,
      stored,
      item.versionStatus,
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
 * A READY_FOR_REVIEW or CHANGES_REQUESTED version first goes back to DRAFT through Commerce
 * (the earlier customer approval no longer matches the new placement).
 */
@Injectable()
export class SavePlacementUseCase {
  constructor(
    private readonly support: PlacementSupport,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly repository: PlacementRepository,
  ) {}

  async execute(request: SavePlacementRequest): Promise<PlacementView> {
    const item = await this.support.resolveItem(request);
    this.support.requireEditable(item);
    await this.support.requireConsentAccepted(item);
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

    let status = item.versionStatus;
    if (status !== 'DRAFT') {
      const moved = await this.support.versions.transition({
        orderId: item.orderId,
        ringItemId: item.ringItemId,
        ringItemVersionId: item.versionId,
        transition: 'RETURN_TO_DRAFT',
      });
      status = moved.status;
    }

    const saved = await this.repository.savePlacement({
      ringItemVersionId: item.versionId,
      sourceId: source.sourceId,
      ...placement,
      vectorAssetKey: source.vector.key,
      mappingVersion: context.spec.mappingVersion,
      constraintsHash: context.spec.constraintsHash,
      placementHash: this.support.hashOf(item, source, context, placement),
      customerIdentityId: item.customerIdentityId,
    });
    return this.support.toView(item, source, context, saved, status);
  }
}
