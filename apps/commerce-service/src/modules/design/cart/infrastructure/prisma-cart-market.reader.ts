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
    const variantIds = lines.map(({ ringVariantId }) => ringVariantId);
    const gemstoneIds = lines.flatMap(({ stones }) =>
      stones.map(({ gemstoneId }) => gemstoneId),
    );
    const engravings = lines.flatMap((line) => line.engravings ?? []);
    const { variants, gemstones } = await new RingConfigurationReader(
      this.prisma,
    ).loadMany(variantIds, gemstoneIds);
    const templateIds = [...variants.values()].map((item) => item.templateId);
    const [prices, stock, sources, covers] = await Promise.all([
      PriceBook.load(this.prisma, {
        at,
        materialIds: [...variants.values()].map((item) => item.materialId),
        templateIds,
        variantIds,
        gemstoneIds,
        engravingTypes: engravings.map((item) => item.engravingType),
      }),
      availableStock(this.prisma, { variantIds, gemstoneIds }),
      ownEngravingSources(this.prisma, ownerId, sourceIdsOf(engravings)),
      templateCovers(this.prisma, templateIds),
    ]);
    return { at, variants, gemstones, sources, prices, stock, covers };
  }

  attachUrls(links: readonly CatalogAssetLink[]): Promise<void> {
    return this.files.attachUrls(links);
  }
}
