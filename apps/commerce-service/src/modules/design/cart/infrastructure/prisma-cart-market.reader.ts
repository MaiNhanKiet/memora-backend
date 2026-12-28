import { Injectable } from '@nestjs/common';
import type { CatalogAssetLink } from '@app/contracts';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { PriceBook } from '../../../shared/price-book/price-book';
import { RingConfigurationReader } from '../../../shared/ring-configuration';
import { availableStock } from '../../../shared/stock-levels/available-stock';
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

  async read(lines: readonly CartLine[]): Promise<CartCatalog> {
    const at = new Date();
    const variantIds = lines.map(({ ringVariantId }) => ringVariantId);
    const gemstoneIds = lines.flatMap(({ stones }) =>
      stones.map(({ gemstoneId }) => gemstoneId),
    );
    const { variants, gemstones } = await new RingConfigurationReader(
      this.prisma,
    ).loadMany(variantIds, gemstoneIds);
    const templateIds = [...variants.values()].map((item) => item.templateId);
    const [prices, stock, covers] = await Promise.all([
      PriceBook.load(this.prisma, {
        at,
        materialIds: [...variants.values()].map((item) => item.materialId),
        templateIds,
        variantIds,
        gemstoneIds,
      }),
      availableStock(this.prisma, { variantIds, gemstoneIds }),
      this.covers(templateIds),
    ]);
    return { at, variants, gemstones, prices, stock, covers };
  }

  attachUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    return this.files.attachUrls(links);
  }

  private async covers(
    templateIds: readonly string[],
  ): Promise<Map<string, string>> {
    if (templateIds.length === 0) return new Map();
    const templates = await this.prisma.ring_templates.findMany({
      where: { id: { in: [...new Set(templateIds)] } },
      select: { id: true, gallery_asset_ids: true },
    });
    return new Map(
      templates.flatMap(({ id, gallery_asset_ids: [cover] }) =>
        cover === undefined ? [] : [[id, cover] as const],
      ),
    );
  }
}
