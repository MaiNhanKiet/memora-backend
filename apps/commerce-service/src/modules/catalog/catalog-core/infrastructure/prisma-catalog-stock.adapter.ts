import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type { SellableStock } from '../../../shared/sellable-stock/domain/sellable-stock';
import { findSellableStock } from '../../../shared/sellable-stock/infrastructure/find-sellable-stock';
import type { CatalogStock } from '../application/catalog-stock.port';

@Injectable()
export class PrismaCatalogStock implements CatalogStock {
  constructor(private readonly prisma: PrismaService) {}

  find(input: {
    variantIds: readonly string[];
    gemstoneOptionIds: readonly string[];
  }): Promise<SellableStock> {
    return findSellableStock(this.prisma, input);
  }
}
