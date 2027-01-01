import { Injectable } from '@nestjs/common';
import type { AssetType } from '@app/contracts';
import type { assets } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  Asset,
  AssetRepository,
  NewAsset,
} from '../application/asset.repository';

@Injectable()
export class PrismaAssetRepository implements AssetRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(asset: NewAsset): Promise<void> {
    await this.prisma.assets.create({
      data: {
        id: asset.id,
        asset_type: asset.assetType,
        storage_key: asset.storageKey,
        file_name: asset.fileName,
        mime_type: asset.mimeType,
        size_bytes: asset.sizeBytes,
        is_private: asset.isPrivate,
        uploaded_by_user_id: asset.uploadedByUserId,
      },
    });
  }

  async find(assetId: string): Promise<Asset | undefined> {
    const row = await this.prisma.assets.findFirst({
      where: { id: assetId, deleted_at: null },
    });
    return row === null ? undefined : toAsset(row);
  }

  async findMany(assetIds: readonly string[]): Promise<Asset[]> {
    const rows = await this.prisma.assets.findMany({
      where: { id: { in: [...assetIds] }, deleted_at: null },
    });
    return rows.map(toAsset);
  }

  async markDeleted(assetIds: readonly string[]): Promise<void> {
    await this.prisma.assets.updateMany({
      where: { id: { in: [...assetIds] }, deleted_at: null },
      data: { deleted_at: new Date() },
    });
  }
}

function toAsset(row: assets): Asset {
  return {
    id: row.id,
    assetType: row.asset_type as AssetType,
    storageKey: row.storage_key,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    isPrivate: row.is_private,
    uploadedByUserId: row.uploaded_by_user_id ?? undefined,
  };
}
