import { Injectable, Logger } from '@nestjs/common';
import { ASSET_REASONS } from '@app/contracts';
import { RECORDING_TRANSFER_MS } from '../../../shared/engraving-sources/canonical-recording';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import {
  receiveFile,
  sendFile,
} from '../../../shared/experience-grpc/file-transfer';
import { orOutage } from '../../../shared/outage';
import type {
  SourceFiles,
  UploadedFile,
} from '../application/source-files.port';

const FIND_TIMEOUT_MS = 4000;

@Injectable()
export class ExperienceSourceFilesAdapter implements SourceFiles {
  private readonly logger = new Logger(ExperienceSourceFilesAdapter.name);

  constructor(private readonly files: AssetFiles) {}

  find(assetId: string): Promise<UploadedFile | undefined> {
    return this.sure(async () => {
      const found = await this.files.resolve([assetId], {
        verifyStored: true,
        timeoutMs: FIND_TIMEOUT_MS,
      });
      const file = found.get(assetId);
      return (
        file && {
          assetType: file.assetType,
          uploadedByUserId: file.uploadedByUserId,
          isStored: file.stored ?? false,
        }
      );
    });
  }

  read(userId: string, assetId: string): Promise<Buffer> {
    return this.sure(async () => {
      const { url } = await this.files.getUrl(userId, assetId);
      return receiveFile(url, RECORDING_TRANSFER_MS);
    });
  }

  storeRecording(userId: string, file: Buffer): Promise<string> {
    return this.sure(async () => {
      const upload = await this.files.createUpload({
        actor: { userId },
        assetType: 'AUDIO',
        fileName: 'ghi-am-chuan.wav',
        mimeType: 'audio/wav',
        sizeBytes: file.length,
        isPrivate: true,
      });
      try {
        await sendFile(upload, file, RECORDING_TRANSFER_MS);
      } catch (error: unknown) {
        this.discard(upload.assetId);
        throw error;
      }
      return upload.assetId;
    });
  }

  delete(assetIds: readonly string[]): Promise<void> {
    return this.sure(() => this.files.delete(assetIds));
  }

  discard(assetId: string): void {
    void this.files.discard([assetId]);
  }

  private sure<T>(work: () => Promise<T>): Promise<T> {
    return orOutage(ASSET_REASONS.STORAGE_UNAVAILABLE, this.logger, work);
  }
}
