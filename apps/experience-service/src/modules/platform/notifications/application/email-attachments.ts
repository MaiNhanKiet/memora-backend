import { Inject, Injectable } from '@nestjs/common';
import {
  ASSET_REPOSITORY,
  type AssetRepository,
} from '../../assets/application/asset.repository';
import {
  ASSET_STORAGE,
  type AssetStorage,
} from '../../assets/application/asset-storage.port';
import {
  EmailSendError,
  type EmailAttachment,
} from './notification-email.sender';

/** The stored file that goes with an email. */
@Injectable()
export class EmailAttachments {
  constructor(
    @Inject(ASSET_REPOSITORY) private readonly assets: AssetRepository,
    @Inject(ASSET_STORAGE) private readonly storage: AssetStorage,
  ) {}

  /** Counts as a failed try of this email only: the others can go on. */
  async read(assetId: string): Promise<EmailAttachment> {
    try {
      const asset = await this.assets.find(assetId);
      const stored =
        asset &&
        (await this.storage.readRange(
          asset.storageKey,
          0,
          asset.sizeBytes - 1,
        ));
      if (!stored) throw new Error('The file is not there');
      return {
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        content: Buffer.from(stored.bytes),
      };
    } catch {
      throw new EmailSendError('REJECTED', 'ATTACHMENT_UNAVAILABLE');
    }
  }
}
