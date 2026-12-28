import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  signatureArtworkKindOf,
  type LockedSignatureArtwork,
  type SignatureArtworkReader,
} from '../application/signature-artwork.port';

/**
 * Reads the ACTIVE design lock of the ring (production) and the placement of the locked version
 * (personalization), like the data-rights repository does for the locked artwork.
 */
@Injectable()
export class PrismaSignatureArtworkReader implements SignatureArtworkReader {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async lockedVersion(ringItemId: string) {
    const item = await this.prisma.design_lock_items.findFirst({
      where: { ring_item_id: ringItemId, design_locks: { status: 'ACTIVE' } },
      orderBy: { created_at: 'desc' },
      select: {
        ring_item_version_id: true,
        design_locks: { select: { order_id: true } },
      },
    });
    return item
      ? {
          orderId: item.design_locks.order_id,
          ringItemVersionId: item.ring_item_version_id,
        }
      : undefined;
  }

  async lockedArtwork(
    ringItemId: string,
  ): Promise<LockedSignatureArtwork | undefined> {
    const item = await this.prisma.design_lock_items.findFirst({
      where: { ring_item_id: ringItemId, design_locks: { status: 'ACTIVE' } },
      orderBy: { created_at: 'desc' },
      select: { ring_item_version_id: true },
    });
    if (!item) return undefined;
    const placement = await this.prisma.personalization_placements.findUnique({
      where: { ring_item_version_id: item.ring_item_version_id },
      select: { vector_asset_key: true },
    });
    if (!placement) return undefined;
    const kind = signatureArtworkKindOf(placement.vector_asset_key);
    return kind ? { assetKey: placement.vector_asset_key, kind } : undefined;
  }
}
