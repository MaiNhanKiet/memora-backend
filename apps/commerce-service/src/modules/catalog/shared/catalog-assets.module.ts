import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { CATALOG_ASSETS } from './application/catalog-assets.port';
import { ExperienceCatalogAssetsAdapter } from './infrastructure/experience-catalog-assets.adapter';

@Module({
  imports: [ExperienceGrpcModule],
  providers: [
    { provide: CATALOG_ASSETS, useClass: ExperienceCatalogAssetsAdapter },
  ],
  exports: [CATALOG_ASSETS],
})
export class CatalogAssetsModule {}
