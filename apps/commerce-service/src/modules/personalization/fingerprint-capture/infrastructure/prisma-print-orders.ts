import { Injectable } from '@nestjs/common';
import type { SourceType } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import type { PrintPlace } from '../../shared/domain/open-print';
import {
  givePrint,
  lockOrderRow,
  requireOpenPrints,
} from '../../shared/infrastructure/open-prints';
import type {
  AcceptedPrint,
  PrintOrders,
} from '../application/print-orders.port';

@Injectable()
export class PrismaPrintOrders implements PrintOrders {
  constructor(private readonly prisma: PrismaService) {}

  require(orderId: string, places: readonly PrintPlace[]) {
    return requireOpenPrints(this.prisma, { orderId, places });
  }

  save(print: AcceptedPrint): Promise<{ replacedAssetIds: string[] }> {
    const { sourceId, orderId, customerId, engravings } = print;
    return this.prisma.$transaction(async (tx) => {
      await lockOrderRow(tx, orderId);
      const { prints } = await requireOpenPrints(tx, {
        orderId,
        customerId,
        places: engravings,
      });
      // The clock of another instance opened the session.
      const now = new Date(Math.max(Date.now(), print.consentedAt.getTime()));
      await tx.engraving_sources.create({
        data: {
          id: sourceId,
          customer_id: customerId,
          source_type: 'FINGERPRINT' satisfies SourceType,
          name: print.name,
          raw_asset_id: print.rawAssetId,
          processed_asset_id: print.cleanedAssetId,
          consent_version: print.consentVersion,
          consented_at: print.consentedAt,
          captured_by_user_id: print.capturedByUserId,
          created_at: now,
        },
      });
      for (const [index, open] of prints.entries()) {
        const { artworkAssetId } = engravings[index];
        await givePrint(tx, open, { sourceId, artworkAssetId }, now);
      }
      await tx.orders.update({
        where: { id: orderId },
        data: { updated_at: now },
      });
      await recordAudit(tx, {
        actorUserId: print.capturedByUserId,
        action: 'ORDER_FINGERPRINT_TAKEN',
        entityType: 'orders',
        entityId: orderId,
        changes: {
          engraving_source_id: [null, sourceId],
          consent_version: [null, print.consentVersion],
          engravings: [
            null,
            engravings.map(({ ringItemId, zoneCode }) => ({
              ring_item_id: ringItemId,
              zone_code: zoneCode,
            })),
          ],
        },
      });
      return {
        replacedAssetIds: prints.flatMap(
          ({ artworkAssetId }) => artworkAssetId ?? [],
        ),
      };
    });
  }

  async cleanedFileOf(sourceId: string): Promise<string | undefined> {
    const source = await this.prisma.engraving_sources.findUnique({
      where: { id: sourceId },
      select: { processed_asset_id: true },
    });
    // Deleted again since then: there is a source, and no file of ours in it.
    return source ? (source.processed_asset_id ?? '') : undefined;
  }

  async unusedFiles(assetIds: readonly string[]): Promise<string[]> {
    const ids = [...assetIds];
    const sources = await this.prisma.engraving_sources.findMany({
      where: {
        OR: [
          { raw_asset_id: { in: ids } },
          { processed_asset_id: { in: ids } },
        ],
      },
      select: { raw_asset_id: true, processed_asset_id: true },
    });
    const used = new Set(
      sources.flatMap((row) => [row.raw_asset_id, row.processed_asset_id]),
    );
    return ids.filter((id) => !used.has(id));
  }

  async unusedFingerprints(
    storedBefore: Date,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.assets.findMany({
      where: {
        asset_type: 'FINGERPRINT',
        deleted_at: null,
        created_at: { lt: storedBefore },
        engraving_sources_engraving_sources_raw_asset_idToassets: { none: {} },
        engraving_sources_engraving_sources_processed_asset_idToassets: {
          none: {},
        },
      },
      select: { id: true },
      orderBy: { created_at: 'asc' },
      take: limit,
    });
    return rows.map(({ id }) => id);
  }
}
