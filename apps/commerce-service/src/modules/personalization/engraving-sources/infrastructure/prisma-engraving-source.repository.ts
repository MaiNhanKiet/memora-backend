import { Injectable } from '@nestjs/common';
import type { SourceType } from '@app/contracts';
import type { engraving_sources } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import type {
  EngravingSourceRepository,
  NewRecording,
  StoredSource,
} from '../application/engraving-source.repository';

@Injectable()
export class PrismaEngravingSourceRepository implements EngravingSourceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    customerId: string,
    sourceType?: SourceType,
  ): Promise<StoredSource[]> {
    const rows = await this.prisma.engraving_sources.findMany({
      where: {
        customer_id: customerId,
        source_type: sourceType,
        deleted_at: null,
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toStoredSource);
  }

  async find(
    customerId: string,
    sourceId: string,
  ): Promise<StoredSource | undefined> {
    const row = await this.prisma.engraving_sources.findFirst({
      where: { id: sourceId, customer_id: customerId },
    });
    return row ? toStoredSource(row) : undefined;
  }

  async findByAsset(
    customerId: string,
    assetId: string,
  ): Promise<StoredSource | undefined> {
    const row = await this.prisma.engraving_sources.findFirst({
      where: { customer_id: customerId, raw_asset_id: assetId },
    });
    return row ? toStoredSource(row) : undefined;
  }

  addRecording(
    customerId: string,
    { name, assetId, consentVersion }: NewRecording,
    limit: number,
  ): Promise<StoredSource | undefined> {
    return this.prisma.$transaction(async (tx) => {
      // No unique index stops two sources with one file, so a double click waits here.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended('engraving-sources:' || ${customerId}, 0))`;
      const owned = await tx.engraving_sources.findMany({
        where: { customer_id: customerId, deleted_at: null },
      });
      const existing = owned.find((row) => row.raw_asset_id === assetId);
      if (existing) return toStoredSource(existing);
      if (owned.length >= limit) return undefined;
      const now = new Date();
      const row = await tx.engraving_sources.create({
        data: {
          customer_id: customerId,
          source_type: 'SOUNDWAVE' satisfies SourceType,
          name,
          raw_asset_id: assetId,
          consent_version: consentVersion,
          consented_at: now,
          created_at: now,
        },
      });
      return toStoredSource(row);
    });
  }

  async rename(
    customerId: string,
    sourceId: string,
    name: string,
  ): Promise<StoredSource | undefined> {
    const [row] = await this.prisma.engraving_sources.updateManyAndReturn({
      where: { id: sourceId, customer_id: customerId, deleted_at: null },
      data: { name },
    });
    return row && toStoredSource(row);
  }

  async markDeleted(
    customerId: string,
    sourceId: string,
    actorUserId: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.engraving_sources.updateMany({
        where: { id: sourceId, customer_id: customerId, deleted_at: null },
        data: {
          raw_asset_id: null,
          processed_asset_id: null,
          deleted_at: new Date(),
        },
      });
      if (count === 0) return;
      await recordAudit(tx, {
        actorUserId,
        action: 'ENGRAVING_SOURCE_DELETED',
        entityType: 'engraving_sources',
        entityId: sourceId,
      });
    });
  }
}

function toStoredSource(row: engraving_sources): StoredSource {
  return {
    id: row.id,
    sourceType: row.source_type as SourceType,
    name: row.name,
    assetIds: [row.raw_asset_id, row.processed_asset_id].filter(
      (id) => id !== null,
    ),
    consentVersion: row.consent_version,
    consentedAt: row.consented_at,
    createdAt: row.created_at,
    isDeleted: row.deleted_at !== null,
  };
}
