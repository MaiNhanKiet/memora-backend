import { Module } from '@nestjs/common';
import { CatalogAssetsModule } from '../shared/catalog-assets.module';
import { RingCatalogQueries } from './application/ring-catalog.queries';
import { RING_CATALOG_READER } from './application/ring-catalog.reader.port';
import { RING_CATALOG_REPOSITORY } from './application/ring-catalog.repository';
import { RingGlbChecks } from './application/ring-glb-checks';
import { TemplateUseCases } from './application/template.use-cases';
import { VariantUseCases } from './application/variant.use-cases';
import { PrismaRingCatalogReader } from './infrastructure/prisma-ring-catalog.reader';
import { PrismaRingCatalogRepository } from './infrastructure/prisma-ring-catalog.repository';
import { RingCatalogGrpcController } from './presentation/ring-catalog.grpc.controller';

/** `catalog.ring_templates` and `catalog.ring_variants`. */
@Module({
  imports: [CatalogAssetsModule],
  controllers: [RingCatalogGrpcController],
  providers: [
    RingCatalogQueries,
    TemplateUseCases,
    VariantUseCases,
    RingGlbChecks,
    { provide: RING_CATALOG_READER, useClass: PrismaRingCatalogReader },
    { provide: RING_CATALOG_REPOSITORY, useClass: PrismaRingCatalogRepository },
  ],
})
export class RingsModule {}
