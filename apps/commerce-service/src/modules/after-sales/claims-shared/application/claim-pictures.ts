import { Inject, Injectable } from '@nestjs/common';
import type { CatalogAssetLink } from '@app/contracts';
import { EvidenceFiles } from '../../../shared/experience-grpc/evidence-files';
import { refused } from './claim-input';
import { CLAIM_STORE, type ClaimStore } from './claim-store.port';

@Injectable()
export class ClaimPictures {
  constructor(
    @Inject(CLAIM_STORE) private readonly claims: ClaimStore,
    private readonly files: EvidenceFiles,
  ) {}

  /** Private pictures this account uploaded. */
  async require(ids: readonly string[], userId: string): Promise<void> {
    const usable = await Promise.all(
      ids.map((id) => this.files.isUsable(id, userId)),
    );
    if (!usable.every(Boolean)) {
      throw refused(
        'evidenceAssetIds',
        'có ảnh không dùng được, mời bạn tải ảnh lên lại',
      );
    }
  }

  /** Short links, for the requester and for staff who look into the claim. */
  async links(ids: readonly string[]): Promise<CatalogAssetLink[]> {
    const uploaders = await this.claims.uploaders(ids);
    return Promise.all(
      ids.map(async (assetId) => {
        const uploadedBy = uploaders.get(assetId);
        const url =
          uploadedBy && (await this.files.link({ assetId, uploadedBy }));
        return { assetId, ...(url && { url }) };
      }),
    );
  }
}
