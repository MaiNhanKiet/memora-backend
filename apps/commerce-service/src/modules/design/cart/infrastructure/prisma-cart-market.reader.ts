import { Injectable } from '@nestjs/common';
import type { CatalogAssetLink } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { ownEngravingSources } from '../../../shared/engraving-sources/own-engraving-sources';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { PriceBook } from '../../../shared/price-book/price-book';
import { RingConfigurationReader } from '../../../shared/ring-configuration';
import { availableStock } from '../../../shared/stock-levels/available-stock';
import { sourceIdsOf } from '../../shared/domain/design-config';
import { templateCovers } from '../../shared/infrastructure/template-covers';
import type {
  CartCatalog,
  CartMarketReader,
} from '../application/cart-market.port';
import type { CartLine } from '../domain/cart-line';

@Injectable()
export class PrismaCartMarketReader implements CartMarketReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: AssetFiles,
  ) {}

  async read(
    ownerId: string,
    lines: readonly CartLine[],
  ): Promise<CartCatalog> {
    const at = new Date();
    const variantIds = present(lines.map((line) => line.ringVariantId));
    const custom = lines.filter((line) => line.designType === 'CUSTOM');
    const approvedIds = present(
      custom.map(({ quote }) => quote?.approvedVariantId),
    );
    const gemstoneIds = lines.flatMap(({ stones }) =>
      stones.map(({ gemstoneId }) => gemstoneId),
    );
    const engravings = lines.flatMap((line) => line.engravings ?? []);
    const { variants, gemstones } = await new RingConfigurationReader(
      this.prisma,
    ).loadMany(variantIds, gemstoneIds);
    const templateIds = [...variants.values()].map((item) => item.templateId);
    const [prices, stock, sources, covers, materialNames, ringSizes] =
      await Promise.all([
        PriceBook.load(this.prisma, {
          at,
          materialIds: [...variants.values()].map((item) => item.materialId),
          templateIds,
          variantIds,
          gemstoneIds,
          engravingTypes: engravings.map((item) => item.engravingType),
        }),
        availableStock(this.prisma, {
          variantIds: [...variantIds, ...approvedIds],
          gemstoneIds,
        }),
        ownEngravingSources(this.prisma, ownerId, sourceIdsOf(engravings)),
        templateCovers(this.prisma, templateIds),
        this.materialNames(present(custom.map(({ materialId }) => materialId))),
        this.ringSizes(present(custom.map(({ ringSizeId }) => ringSizeId))),
      ]);
    return {
      at,
      variants,
      gemstones,
      sources,
      prices,
      stock,
      covers,
      materialNames,
      ringSizes,
    };
  }

  attachUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    return this.files.attachUrls(links);
  }

  private async materialNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.materials.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  private async ringSizes(ids: string[]): Promise<CartCatalog['ringSizes']> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.ring_sizes.findMany({
      where: { id: { in: ids } },
      select: { id: true, code: true, inner_diameter_mm: true },
    });
    return new Map(
      rows.map(({ id, code, inner_diameter_mm }) => [
        id,
        { code, innerDiameterMm: Number(inner_diameter_mm) },
      ]),
    );
  }
}

function present(ids: readonly (string | undefined)[]): string[] {
  return ids.filter((id) => id !== undefined);
}
