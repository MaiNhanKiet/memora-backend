import { Injectable, Logger } from '@nestjs/common';
import { ASSET_REASONS } from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { orOutage } from '../../../shared/outage';

const TIMEOUT_MS = 5000;

/** Pictures of transfers that were made by hand. */
@Injectable()
export class EvidenceFiles {
  private readonly logger = new Logger(EvidenceFiles.name);

  constructor(private readonly assets: AssetFiles) {}

  /** A private picture this Manager uploaded, so nobody can point at a file of somebody else. */
  async isUsable(assetId: string, managerId: string): Promise<boolean> {
    const files = await orOutage(
      ASSET_REASONS.STORAGE_UNAVAILABLE,
      this.logger,
      () =>
        this.assets.resolve([assetId], {
          verifyStored: true,
          timeoutMs: TIMEOUT_MS,
        }),
    );
    const file = files.get(assetId);
    return (
      file?.assetType === 'IMAGE' &&
      file.isPrivate === true &&
      file.uploadedByUserId === managerId &&
      file.stored === true
    );
  }
}
