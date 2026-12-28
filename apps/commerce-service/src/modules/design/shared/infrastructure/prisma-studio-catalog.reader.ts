import { Injectable } from '@nestjs/common';
import type { CatalogAssetLink } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { ownEngravingSources } from '../../../shared/engraving-sources/own-engraving-sources';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { RingConfigurationReader } from '../../../shared/ring-configuration';
import { sourceIdsOf } from '../../../shared/ring-designs/design-config';
import { templateCovers } from '../../../shared/ring-designs/template-covers';
import type {
  CatalogNeeds,
  ShownCatalog,
  StudioCatalogReader,
} from '../application/studio-catalog.port';
import type { CatalogChoice } from '../domain/review-custom';

@Injectable()
export class PrismaStudioCatalogReader implements StudioCatalogReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: AssetFiles,
  ) {}

  async read(
    customerId: string,
    designs: readonly CatalogNeeds[],
  ): Promise<ShownCatalog> {
    const [{ variants, gemstones }, materials, ringSizes, sources] =
      await Promise.all([
        new RingConfigurationReader(this.prisma).loadMany(
          present(designs.map(({ ringVariantId }) => ringVariantId)),
          designs.flatMap(({ stones }) =>
            stones.map(({ gemstoneId }) => gemstoneId),
          ),
        ),
        this.materials(present(designs.map(({ materialId }) => materialId))),
        this.ringSizes(present(designs.map(({ ringSizeId }) => ringSizeId))),
        ownEngravingSources(
          this.prisma,
          customerId,
          designs.flatMap(({ engravings }) => sourceIdsOf(engravings)),
        ),
      ]);
    const covers = await templateCovers(
      this.prisma,
      [...variants.values()].map(({ templateId }) => templateId),
    );
    return { variants, gemstones, materials, ringSizes, sources, covers };
  }

  attachUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    return this.files.attachUrls(links);
  }

  attachModelUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    return this.files.attachPrivateUrls(links);
  }

  private async materials(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, CatalogChoice>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.materials.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, name: true, is_active: true },
    });
    return new Map(
      rows.map((row) => [row.id, { label: row.name, isActive: row.is_active }]),
    );
  }

  private async ringSizes(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, CatalogChoice>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.ring_sizes.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, code: true, is_active: true },
    });
    return new Map(
      rows.map((row) => [row.id, { label: row.code, isActive: row.is_active }]),
    );
  }
}

function present(ids: readonly (string | undefined)[]): string[] {
  return [...new Set(ids.filter((id) => id !== undefined))];
}
