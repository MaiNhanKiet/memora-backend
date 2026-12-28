import { Module } from '@nestjs/common';
import { CatalogAssetsModule } from '../shared/catalog-assets.module';
import { GEMSTONE_REPOSITORY } from './application/gemstone.repository';
import { GemstoneUseCases } from './application/gemstone.use-cases';
import { PrismaGemstoneRepository } from './infrastructure/prisma-gemstone.repository';
import { GemstoneGrpcController } from './presentation/gemstone.grpc.controller';

/** `catalog.gemstones`: one row is one SKU. */
@Module({
  imports: [CatalogAssetsModule],
  controllers: [GemstoneGrpcController],
  providers: [
    GemstoneUseCases,
    { provide: GEMSTONE_REPOSITORY, useClass: PrismaGemstoneRepository },
  ],
})
export class GemstonesModule {}
