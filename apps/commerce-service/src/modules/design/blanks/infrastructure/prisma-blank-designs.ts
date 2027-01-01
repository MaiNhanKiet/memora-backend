import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  ring_designs,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { RingDesign } from '../../shared/domain/ring-design';
import {
  readAiVersions,
  type StoredAiVersion,
} from '../../shared/infrastructure/ai-versions-json';
import {
  readStoredConfig,
  toStoredConfig,
} from '../../../shared/ring-designs/design-config-json';
import { toRingDesign } from '../../shared/infrastructure/design-row';
import { lockDesign } from '../../../shared/ring-designs/lock-design';
import { releaseAcceptedQuote } from '../../../shared/ring-designs/quote-rows';
import type {
  BlankDesign,
  BlankDesigns,
  NewBlankVersion,
} from '../application/blank-designs.port';
import { blankRefusal, type BlankRefusal } from '../domain/blank-refusal';

@Injectable()
export class PrismaBlankDesigns implements BlankDesigns {
  constructor(private readonly prisma: PrismaService) {}

  async find(
    customerId: string,
    designId: string,
  ): Promise<BlankDesign | undefined> {
    const row = await this.prisma.ring_designs.findFirst({
      where: { id: designId, customer_id: customerId },
    });
    return row
      ? {
          design: toRingDesign(row),
          versions: readAiVersions(row.design_config).map((version) => ({
            glbAssetId: version.glb_asset_id,
            createdAt: version.created_at,
          })),
        }
      : undefined;
  }

  addVersion(
    customerId: string,
    designId: string,
    version: NewBlankVersion,
  ): Promise<BlankRefusal | 'MISSING' | undefined> {
    return this.prisma.$transaction(async (tx) => {
      const row = await lockDesign(tx, customerId, designId);
      if (!row) return 'MISSING';
      const versions = readAiVersions(row.design_config);
      if (versions.some((v) => v.glb_asset_id === version.glbAssetId)) {
        return undefined;
      }
      const refusal = blankRefusal(toRingDesign(row));
      if (refusal) return refusal;
      const added: StoredAiVersion = {
        user_input: version.userInput,
        reference_asset_id: version.referenceAssetId,
        analysis: version.analysis as Prisma.JsonObject,
        prompt: version.prompt,
        glb_asset_id: version.glbAssetId,
        created_at: new Date().toISOString(),
      };
      await useModel(tx, row, version.glbAssetId, [...versions, added]);
      return undefined;
    });
  }

  selectVersion(
    customerId: string,
    designId: string,
    glbAssetId: string,
  ): Promise<RingDesign | BlankRefusal | 'MISSING' | 'NOT_A_VERSION'> {
    return this.prisma.$transaction(async (tx) => {
      const row = await lockDesign(tx, customerId, designId);
      if (!row) return 'MISSING';
      const refusal = blankRefusal(toRingDesign(row));
      if (refusal) return refusal;
      const versions = readAiVersions(row.design_config);
      if (!versions.some((v) => v.glb_asset_id === glbAssetId)) {
        return 'NOT_A_VERSION';
      }
      if (row.glb_asset_id === glbAssetId) return toRingDesign(row);
      return toRingDesign(await useModel(tx, row, glbAssetId, versions));
    });
  }
}

/** Another blank is another ring: its price no longer holds, and its scale was for the old model. */
async function useModel(
  tx: Prisma.TransactionClient,
  row: ring_designs,
  glbAssetId: string,
  versions: readonly StoredAiVersion[],
): Promise<ring_designs> {
  const now = new Date();
  if (row.status === 'IN_CART') await releaseAcceptedQuote(tx, row.id, now);
  return tx.ring_designs.update({
    where: { id: row.id },
    data: {
      glb_asset_id: glbAssetId,
      design_config: toStoredConfig(
        { ...readStoredConfig(row.design_config), glbScale: undefined },
        { ai_versions: versions } as unknown as Prisma.JsonObject,
      ),
      status: 'DRAFT',
      updated_at: now,
    },
  });
}
