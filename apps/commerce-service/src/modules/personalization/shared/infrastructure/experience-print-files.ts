import { Injectable, Logger } from '@nestjs/common';
import { ASSET_REASONS, type AssetType } from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import {
  receiveFile,
  sendFile,
} from '../../../shared/experience-grpc/file-transfer';
import { orOutage } from '../../../shared/outage';
import type {
  PrintFileKind,
  PrintFiles,
} from '../application/print-files.port';

/** None is larger than a few hundred kilobytes. */
const TRANSFER_MS = 8000;

const FILES: Readonly<
  Record<
    PrintFileKind,
    { assetType: AssetType; fileName: string; mimeType: string }
  >
> = {
  RAW: {
    assetType: 'FINGERPRINT',
    fileName: 'van-tay.bmp',
    mimeType: 'image/bmp',
  },
  CLEANED: {
    assetType: 'FINGERPRINT',
    fileName: 'van-tay-sach.png',
    mimeType: 'image/png',
  },
  ARTWORK: {
    assetType: 'ARTWORK',
    fileName: 'khac-van-tay.svg',
    mimeType: 'image/svg+xml',
  },
};

/** A customer is an account, so the files are theirs in Experience too. */
@Injectable()
export class ExperiencePrintFiles implements PrintFiles {
  private readonly logger = new Logger(ExperiencePrintFiles.name);

  constructor(private readonly files: AssetFiles) {}

  store(customerId: string, kind: PrintFileKind, file: Buffer) {
    return this.sure(async () => {
      const upload = await this.files.createUpload({
        actor: { userId: customerId },
        ...FILES[kind],
        sizeBytes: file.length,
        isPrivate: true,
      });
      try {
        await sendFile(upload, file, TRANSFER_MS);
      } catch (error: unknown) {
        void this.discard([upload.assetId]);
        throw error;
      }
      return upload.assetId;
    });
  }

  read(customerId: string, assetId: string): Promise<Buffer> {
    return this.sure(async () => {
      const { url } = await this.files.getFingerprintUrl(customerId, assetId);
      return receiveFile(url, TRANSFER_MS);
    });
  }

  link(customerId: string, assetId: string) {
    return this.sure(() => this.files.getFingerprintUrl(customerId, assetId));
  }

  discard(assetIds: readonly string[]): Promise<void> {
    return this.files.discard(assetIds);
  }

  private sure<T>(work: () => Promise<T>): Promise<T> {
    return orOutage(ASSET_REASONS.STORAGE_UNAVAILABLE, this.logger, work);
  }
}
