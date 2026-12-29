import { Injectable, Logger } from '@nestjs/common';
import { ASSET_REASONS } from '@app/contracts';
import { orOutage } from '../outage';
import { AssetFiles, codeOf } from './asset-files';

const TIMEOUT_MS = 5000;

/** Pictures staff take as a proof: of a transfer made by hand, of rings a customer did not want. */
@Injectable()
export class EvidenceFiles {
  private readonly logger = new Logger(EvidenceFiles.name);

  constructor(private readonly assets: AssetFiles) {}

  /** A private picture this account uploaded, so nobody can point at a file of somebody else. */
  async isUsable(assetId: string, userId: string): Promise<boolean> {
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
      file.uploadedByUserId === userId &&
      file.stored === true
    );
  }

  /** For staff who look into it. Without an answer the rest is still worth showing. */
  async link({
    assetId,
    uploadedBy,
  }: {
    readonly assetId: string;
    readonly uploadedBy: string;
  }): Promise<string | undefined> {
    try {
      return (await this.assets.getUrl(uploadedBy, assetId)).url;
    } catch (error: unknown) {
      this.logger.warn(`Answering without a photo (${codeOf(error)})`);
      return undefined;
    }
  }
}
