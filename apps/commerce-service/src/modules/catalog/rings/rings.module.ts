import { Module } from '@nestjs/common';
import { CatalogAssetsModule } from '../shared/catalog-assets.module';
import { RING_ADVICE_READER } from './application/ring-advice.reader.port';
import { RingAdviceQueries } from './application/ring-advice.queries';
import { RingCatalogQueries } from './application/ring-catalog.queries';
import { RING_CATALOG_READER } from './application/ring-catalog.reader.port';
import { RING_CATALOG_REPOSITORY } from './application/ring-catalog.repository';
import { RingGlbChecks } from './application/ring-glb-checks';
import { TemplateUseCases } from './application/template.use-cases';
import { VariantUseCases } from './application/variant.use-cases';
import { PrismaRingAdviceReader } from './infrastructure/prisma-ring-advice.reader';
import { PrismaRingCatalogReader } from './infrastructure/prisma-ring-catalog.reader';
import { PrismaRingCatalogRepository } from './infrastructure/prisma-ring-catalog.repository';
import { RingAdviceGrpcController } from './presentation/ring-advice.grpc.controller';
import { RingCatalogGrpcController } from './presentation/ring-catalog.grpc.controller';

/** `catalog.ring_templates` and `catalog.ring_variants`. */
@Module({
  imports: [CatalogAssetsModule],
  controllers: [RingCatalogGrpcController, RingAdviceGrpcController],
  providers: [
    RingCatalogQueries,
    RingAdviceQueries,
    TemplateUseCases,
    VariantUseCases,
    RingGlbChecks,
    { provide: RING_ADVICE_READER, useClass: PrismaRingAdviceReader },
    { provide: RING_CATALOG_READER, useClass: PrismaRingCatalogReader },
    { provide: RING_CATALOG_REPOSITORY, useClass: PrismaRingCatalogRepository },
  ],
})
export class RingsModule {}
