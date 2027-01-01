import { Injectable, Logger } from '@nestjs/common';
import { ASSET_REASONS } from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { sendFile } from '../../../shared/experience-grpc/file-transfer';
import { orOutage } from '../../../shared/outage';
import type { ArtworkFiles } from '../application/artwork-files.port';

const SEND_TIMEOUT_MS = 10_000;

@Injectable()
export class ExperienceArtworkFiles implements ArtworkFiles {
  private readonly logger = new Logger(ExperienceArtworkFiles.name);

  constructor(private readonly files: AssetFiles) {}

  async store(customerId: string, svgs: readonly string[]): Promise<string[]> {
    const stored: string[] = [];
    try {
      await orOutage(
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        this.logger,
        async () => {
          for (const svg of svgs) {
            const file = Buffer.from(svg, 'utf8');
            // Only an account has engravings, so its owner is a user.
            const upload = await this.files.createUpload({
              actor: { userId: customerId },
              assetType: 'ARTWORK',
              fileName: 'khac.svg',
              mimeType: 'image/svg+xml',
              sizeBytes: file.length,
            });
            stored.push(upload.assetId);
            await sendFile(upload, file, SEND_TIMEOUT_MS);
          }
        },
      );
      return stored;
    } catch (error: unknown) {
      await this.discard(stored);
      throw error;
    }
  }

  discard(assetIds: readonly string[]): Promise<void> {
    return this.files.discard(assetIds);
  }
}
