import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PlacementView } from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/object-storage/object-storage.port';
import { PREVIEW_SECONDS } from './design-review.use-cases';
import type { ItemContext } from './placement-support';
import {
  PLACEMENT_REPOSITORY,
  type PlacementRecord,
  type PlacementRepository,
} from './placement.repository';

/**
 * PV-01. Adds the customer's SVG preview to a placement read (PERSO-015 / PERSO-016): a short
 * signed URL for the stored placement of that exact ring item version. The owner check already
 * ran in `resolveItem`. The PERSO-01 consent rule (accepted consent and an active binding) is
 * applied before signing; when it fails the placement is still returned, without `preview`,
 * and `previewUnavailableReason` says why. A missing object or a storage failure is
 * PREVIEW_NOT_READY.
 */
@Injectable()
export class PlacementPreviewService {
  private readonly logger = new Logger(PlacementPreviewService.name);

  constructor(
    @Inject(PLACEMENT_REPOSITORY)
    private readonly repository: PlacementRepository,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  async attach(
    view: PlacementView,
    item: ItemContext,
    stored: PlacementRecord | undefined,
  ): Promise<PlacementView> {
    if (stored === undefined) {
      return view;
    }
    const consentAccepted = await this.repository.hasAcceptedConsent(
      item.ringItemId,
      item.customerIdentityId,
    );
    if (!consentAccepted) {
      return { ...view, previewUnavailableReason: 'CONSENT_REVOKED' };
    }
    if (stored.vectorAssetKey === '') {
      return { ...view, previewUnavailableReason: 'PREVIEW_NOT_READY' };
    }
    try {
      if (!(await this.storage.objectExists(stored.vectorAssetKey))) {
        return { ...view, previewUnavailableReason: 'PREVIEW_NOT_READY' };
      }
      const presigned = await this.storage.presignGet(stored.vectorAssetKey, {
        expiresInSeconds: PREVIEW_SECONDS,
        contentType: 'image/svg+xml',
      });
      return {
        ...view,
        preview: {
          svgUrl: presigned.url,
          expiresInSeconds: PREVIEW_SECONDS,
          ringItemVersionId: stored.ringItemVersionId,
          placementHash: stored.placementHash,
        },
      };
    } catch (error) {
      this.logger.warn(
        `Placement preview of version ${stored.ringItemVersionId} was not signed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return { ...view, previewUnavailableReason: 'PREVIEW_NOT_READY' };
    }
  }
}
