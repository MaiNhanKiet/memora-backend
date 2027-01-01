import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ErrorReason } from '@app/common';
import {
  ASSET_REASONS,
  MEMORY_LIMITS,
  MEMORY_SLOT_FILES,
  type CatalogAssetLink,
  type MemoryFile,
  type MemorySlotType,
} from '@app/contracts';
import {
  ASSET_REPOSITORY,
  type Asset,
  type AssetRepository,
} from '../../../platform/assets/application/asset.repository';
import {
  ASSET_STORAGE,
  type AssetStorage,
} from '../../../platform/assets/application/asset-storage.port';
import { memoryOutage } from './memory-errors';
import { MEMORY_REPOSITORY, type MemoryRepository } from './memory.repository';
import { MEMORY_RINGS, type MemoryRings } from './memory-rings.port';

const LINK_SECONDS = 10 * 60;
/** Signed at the start of the hour, so a page that is opened again finds the picture in its cache. */
const PREVIEW_LINK_SECONDS = 2 * 60 * 60;

export interface FileOfSlot {
  readonly key: string;
  readonly type: MemorySlotType;
  readonly assetId: string;
}

/** The pictures and the sound of a memory. A link is a credential: it is never logged. */
@Injectable()
export class MemoryFiles {
  private readonly logger = new Logger(MemoryFiles.name);

  constructor(
    @Inject(ASSET_REPOSITORY) private readonly assets: AssetRepository,
    @Inject(ASSET_STORAGE) private readonly storage: AssetStorage,
    @Inject(MEMORY_REPOSITORY) private readonly memories: MemoryRepository,
    @Inject(MEMORY_RINGS) private readonly rings: MemoryRings,
  ) {}

  /** With short links, only for whoever may read the memory. Files that are gone are left out. */
  async open(assetIds: readonly string[]): Promise<Map<string, MemoryFile>> {
    const found = await this.find(assetIds);
    const files = await Promise.all(
      found.map(async (asset): Promise<[string, MemoryFile]> => {
        const link = await this.sign(asset, LINK_SECONDS);
        return [
          asset.id,
          {
            assetId: asset.id,
            mimeType: asset.mimeType,
            sizeBytes: String(asset.sizeBytes),
            url: link?.url,
            expiresAt: link?.expiresAt.toISOString(),
          },
        ];
      }),
    );
    return new Map(files);
  }

  /** The pictures of templates. Everybody sees them, so a private file gets no link. */
  async previews(
    assetIds: readonly string[],
  ): Promise<Map<string, CatalogAssetLink>> {
    const signedAt = new Date();
    signedAt.setUTCMinutes(0, 0, 0);
    const found = await this.find(assetIds);
    const links = await Promise.all(
      found.map(async (asset): Promise<[string, CatalogAssetLink]> => {
        const link = asset.isPrivate
          ? undefined
          : await this.sign(asset, PREVIEW_LINK_SECONDS, signedAt);
        return [asset.id, { assetId: asset.id, url: link?.url }];
      }),
    );
    return new Map(links);
  }

  /** Why these files cannot be put into a memory of this person. 503 while the storage is away. */
  async problems(
    files: readonly FileOfSlot[],
    ownerUserId: string,
  ): Promise<ErrorReason[]> {
    if (files.length === 0) return [];
    if (!this.storage.available) throw storageAway();
    const found = await this.assets.findMany(
      files.map(({ assetId }) => assetId),
    );
    const problems = await Promise.all(
      files.map(async ({ key, type, assetId }) => {
        const asset = found.find(({ id }) => id === assetId);
        const problem = await this.problemOf(asset, type, ownerUserId);
        return problem ? [{ field: `slots.${key}`, ...problem }] : [];
      }),
    );
    return problems.flat();
  }

  /** The picture of a template. */
  async isPublicPicture(assetId: string): Promise<boolean> {
    if (!this.storage.available) throw storageAway();
    const asset = await this.assets.find(assetId);
    return (
      asset?.assetType === 'IMAGE' &&
      !asset.isPrivate &&
      (await this.isStored(asset))
    );
  }

  /**
   * Those of `assetIds` that may be deleted once this memory lets go of them. A claim can point to the
   * same picture. While Commerce does not answer nothing is deleted.
   */
  async removable(assetIds: readonly string[]): Promise<string[]> {
    if (assetIds.length === 0) return [];
    try {
      const used = await this.rings.listUsedFiles(assetIds);
      return assetIds.filter((id) => !used.includes(id));
    } catch {
      this.logger.warn(
        `${assetIds.length} unused files are kept: Commerce does not answer`,
      );
      return [];
    }
  }

  /** After the commit. Never rejects. */
  async discard(
    files: readonly { readonly id: string; readonly storageKey: string }[],
  ): Promise<void> {
    const kept: string[] = [];
    for (const { id, storageKey } of files) {
      try {
        await this.storage.delete(storageKey);
      } catch {
        kept.push(id);
      }
    }
    if (kept.length === 0) return;
    this.logger.warn(`${kept.length} unused files are still stored`);
    await this.memories.keepFiles(kept).catch(() => undefined);
  }

  private async problemOf(
    asset: Asset | undefined,
    type: MemorySlotType,
    ownerUserId: string,
  ): Promise<ErrorReason | undefined> {
    // The same answer for a file of somebody else, so an id tells nothing.
    if (asset?.uploadedByUserId !== ownerUserId || !asset.isPrivate) {
      return { code: 'FILE_NOT_FOUND', message: 'Không tìm thấy tệp này.' };
    }
    if (asset.assetType !== MEMORY_SLOT_FILES[type]) {
      return {
        code: 'FILE_TYPE_WRONG',
        message:
          type === 'AUDIO' ? 'Ô này cần tệp âm thanh.' : 'Ô này cần tệp ảnh.',
      };
    }
    if (type === 'IMAGE' && asset.sizeBytes > MEMORY_LIMITS.IMAGE_BYTES) {
      return { code: 'FILE_TOO_LARGE', message: 'Mỗi ảnh tối đa 5 MB.' };
    }
    if (!(await this.isStored(asset))) {
      return { code: 'FILE_NOT_UPLOADED', message: 'Tệp chưa tải lên xong.' };
    }
    return undefined;
  }

  private find(assetIds: readonly string[]): Promise<Asset[]> {
    return assetIds.length === 0
      ? Promise.resolve([])
      : this.assets.findMany([...new Set(assetIds)]);
  }

  /** A page is shown without its files rather than not at all. */
  private async sign(asset: Asset, seconds: number, signedAt?: Date) {
    if (!this.storage.available) return undefined;
    try {
      return await this.storage.presignRead(
        asset.storageKey,
        asset,
        seconds,
        signedAt,
      );
    } catch {
      this.logger.warn('A file is shown without its link');
      return undefined;
    }
  }

  private async isStored({ storageKey }: Asset): Promise<boolean> {
    try {
      return await this.storage.exists(storageKey);
    } catch {
      throw storageAway();
    }
  }
}

function storageAway() {
  return memoryOutage(ASSET_REASONS.STORAGE_UNAVAILABLE);
}
