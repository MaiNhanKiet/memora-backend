import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { PriceBook } from '../../../shared/price-book/price-book';
import { availableStock } from '../../../shared/stock-levels/available-stock';
import type {
  QuoteMarketQuery,
  QuoteMarketReader,
} from '../application/quote-market.port';

@Injectable()
export class PrismaQuoteMarketReader implements QuoteMarketReader {
  constructor(private readonly prisma: PrismaService) {}

  async read(query: QuoteMarketQuery) {
    const { at, materialId, blankId, gemstoneIds, engravingTypes } = query;
    const [prices, stock] = await Promise.all([
      PriceBook.load(this.prisma, {
        at,
        materialIds: materialId === undefined ? [] : [materialId],
        gemstoneIds,
        engravingTypes,
      }),
      availableStock(this.prisma, {
        variantIds: blankId === undefined ? [] : [blankId],
        gemstoneIds,
      }),
    ]);
    return { prices, stock };
  }
}
