import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  PriceBook,
  type PriceBookQuery,
} from '../../../shared/price-book/price-book';
import {
  RingConfigurationReader,
  type RingConfiguration,
} from '../../../shared/ring-configuration';
import type { RingPriceSource } from '../application/ring-price-source.port';

@Injectable()
export class PrismaRingPriceSource implements RingPriceSource {
  constructor(private readonly prisma: PrismaService) {}

  configuration(
    ringVariantId: string,
    gemstoneIds: readonly string[],
  ): Promise<RingConfiguration> {
    return new RingConfigurationReader(this.prisma).load(
      ringVariantId,
      gemstoneIds,
    );
  }

  prices(query: PriceBookQuery): Promise<PriceBook> {
    return PriceBook.load(this.prisma, query);
  }
}
